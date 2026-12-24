package service

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// withSystemTaskRegistry swaps the package registry for the given handlers for
// the duration of a test and restores the original registry afterward.
func withSystemTaskRegistry(t *testing.T, handlers ...SystemTaskHandler) {
	t.Helper()
	systemTaskHandlersMu.Lock()
	saved := systemTaskHandlers
	systemTaskHandlers = map[string]SystemTaskHandler{}
	for _, h := range handlers {
		systemTaskHandlers[h.Type()] = h
	}
	systemTaskHandlersMu.Unlock()
	t.Cleanup(func() {
		systemTaskHandlersMu.Lock()
		systemTaskHandlers = saved
		systemTaskHandlersMu.Unlock()
	})
}

type stubScheduledHandler struct {
	taskType string
	enabled  bool
	interval time.Duration
	onRun    func(ctx context.Context, task *model.SystemTask, runnerID string)
}

type stubSystemTaskRunResult struct {
	taskID   string
	taskType string
	err      error
}

func (h *stubScheduledHandler) Type() string { return h.taskType }

func (h *stubScheduledHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	if h.onRun != nil {
		h.onRun(ctx, task, runnerID)
	}
}

func (h *stubScheduledHandler) Enabled() bool           { return h.enabled }
func (h *stubScheduledHandler) Interval() time.Duration { return h.interval }
func (h *stubScheduledHandler) NewPayload() any         { return nil }

func countSystemTasks(t *testing.T, taskType string) int64 {
	t.Helper()
	var count int64
	require.NoError(t, model.DB.Model(&model.SystemTask{}).Where("type = ?", taskType).Count(&count).Error)
	return count
}

func TestSystemTaskSchedulerCreatesWhenDueAndDedups(t *testing.T) {
	truncate(t)

	handler := &stubScheduledHandler{taskType: "test_scheduled", enabled: true, interval: time.Minute}
	withSystemTaskRegistry(t, handler)

	runSystemTaskScheduler()
	require.Equal(t, int64(1), countSystemTasks(t, handler.taskType))

	// An active (pending) row already exists, so a second pass must not create
	// another row.
	runSystemTaskScheduler()
	require.Equal(t, int64(1), countSystemTasks(t, handler.taskType))

	// Finish the run; with a fresh updated_at the next run is not due yet.
	latest, err := model.GetLatestSystemTask(handler.taskType)
	require.NoError(t, err)
	require.NotNil(t, latest)
	_, claimed, err := model.ClaimSystemTask(latest.ID, handler.taskType, "runner-a", common.GetTimestamp()+60)
	require.NoError(t, err)
	require.True(t, claimed)
	require.NoError(t, model.FinishSystemTask(latest.TaskID, "runner-a", model.SystemTaskStatusSucceeded, nil, ""))

	runSystemTaskScheduler()
	require.Equal(t, int64(1), countSystemTasks(t, handler.taskType))

	// Backdate the finished row beyond the interval -> the job becomes due again.
	require.NoError(t, model.DB.Model(&model.SystemTask{}).
		Where("task_id = ?", latest.TaskID).
		Update("updated_at", common.GetTimestamp()-120).Error)

	runSystemTaskScheduler()
	require.Equal(t, int64(2), countSystemTasks(t, handler.taskType))
}

func TestSystemTaskSchedulerSkipsDisabled(t *testing.T) {
	truncate(t)

	handler := &stubScheduledHandler{taskType: "test_disabled", enabled: false, interval: time.Minute}
	withSystemTaskRegistry(t, handler)

	runSystemTaskScheduler()
	assert.Equal(t, int64(0), countSystemTasks(t, handler.taskType))
}

func TestSystemTaskClaimPassDispatchesByType(t *testing.T) {
	truncate(t)

	ran := make(chan stubSystemTaskRunResult, 1)
	handler := &stubScheduledHandler{
		taskType: "test_dispatch",
		enabled:  true,
		interval: time.Minute,
		onRun: func(_ context.Context, task *model.SystemTask, runnerID string) {
			ran <- stubSystemTaskRunResult{
				taskType: task.Type,
				err:      model.FinishSystemTask(task.TaskID, runnerID, model.SystemTaskStatusSucceeded, nil, ""),
			}
		},
	}
	withSystemTaskRegistry(t, handler)

	_, err := model.CreateSystemTask(handler.taskType, nil, nil)
	require.NoError(t, err)

	var running sync.WaitGroup
	defer running.Wait()
	runSystemTaskClaimPass(t.Context(), "runner-dispatch", &running)

	select {
	case got := <-ran:
		require.NoError(t, got.err)
		assert.Equal(t, handler.taskType, got.taskType)
	case <-time.After(2 * time.Second):
		t.Fatal("claimed task was not dispatched to its handler")
	}

	require.Eventually(t, func() bool {
		latest, err := model.GetLatestSystemTask(handler.taskType)
		return err == nil && latest != nil && latest.Status == model.SystemTaskStatusSucceeded
	}, 2*time.Second, 20*time.Millisecond)
}

func TestSystemTaskClaimPassDispatchesEarliestPendingByType(t *testing.T) {
	truncate(t)

	ran := make(chan stubSystemTaskRunResult, 2)
	handlerA := &stubScheduledHandler{
		taskType: "test_dispatch_a",
		enabled:  true,
		interval: time.Minute,
		onRun: func(_ context.Context, task *model.SystemTask, runnerID string) {
			ran <- stubSystemTaskRunResult{
				taskID: task.TaskID,
				err:    model.FinishSystemTask(task.TaskID, runnerID, model.SystemTaskStatusSucceeded, nil, ""),
			}
		},
	}
	handlerB := &stubScheduledHandler{
		taskType: "test_dispatch_b",
		enabled:  true,
		interval: time.Minute,
		onRun: func(_ context.Context, task *model.SystemTask, runnerID string) {
			ran <- stubSystemTaskRunResult{
				taskID: task.TaskID,
				err:    model.FinishSystemTask(task.TaskID, runnerID, model.SystemTaskStatusSucceeded, nil, ""),
			}
		},
	}
	withSystemTaskRegistry(t, handlerA, handlerB)

	firstA, err := model.CreateSystemTask(handlerA.taskType, nil, nil)
	require.NoError(t, err)
	secondTaskID, err := model.GenerateSystemTaskID()
	require.NoError(t, err)
	secondA := &model.SystemTask{
		TaskID: secondTaskID,
		Type:   handlerA.taskType,
		Status: model.SystemTaskStatusPending,
	}
	require.NoError(t, model.DB.Create(secondA).Error)
	firstB, err := model.CreateSystemTask(handlerB.taskType, nil, nil)
	require.NoError(t, err)

	var running sync.WaitGroup
	defer running.Wait()
	runSystemTaskClaimPass(t.Context(), "runner-dispatch", &running)

	got := map[string]bool{}
	for range 2 {
		select {
		case result := <-ran:
			require.NoError(t, result.err)
			got[result.taskID] = true
		case <-time.After(2 * time.Second):
			t.Fatal("claimed tasks were not dispatched to their handlers")
		}
	}

	assert.True(t, got[firstA.TaskID])
	assert.True(t, got[firstB.TaskID])
	assert.False(t, got[secondA.TaskID])

	require.Eventually(t, func() bool {
		reloaded, err := model.GetSystemTaskByTaskID(secondA.TaskID)
		return err == nil && reloaded != nil && reloaded.Status == model.SystemTaskStatusPending
	}, 2*time.Second, 20*time.Millisecond)
}

func TestEnqueueSystemTaskReportsCreatedAndExistingActive(t *testing.T) {
	truncate(t)

	first, created, err := EnqueueSystemTask("test_enqueue", map[string]bool{"manual": true})
	require.NoError(t, err)
	require.True(t, created)
	require.NotNil(t, first)

	existing, created, err := EnqueueSystemTask("test_enqueue", nil)
	require.NoError(t, err)
	require.False(t, created)
	require.NotNil(t, existing)
	assert.Equal(t, first.TaskID, existing.TaskID)

	_, claimed, err := model.ClaimSystemTask(first.ID, first.Type, "runner-a", common.GetTimestamp()+60)
	require.NoError(t, err)
	require.True(t, claimed)
	require.NoError(t, model.FinishSystemTask(first.TaskID, "runner-a", model.SystemTaskStatusSucceeded, nil, ""))

	second, created, err := EnqueueSystemTask("test_enqueue", nil)
	require.NoError(t, err)
	require.True(t, created)
	require.NotNil(t, second)
	assert.NotEqual(t, first.TaskID, second.TaskID)
}

func TestStopSystemTaskRunnerJoinsSettlementAndPreventsNewClaims(t *testing.T) {
	truncate(t)
	oldMaster := common.IsMasterNode
	common.IsMasterNode = true
	entered, canceled, release := make(chan struct{}), make(chan struct{}), make(chan struct{})
	unblock := sync.OnceFunc(func() { close(release) })
	seedUser(t, 1, 900)
	handler := &stubScheduledHandler{taskType: "shutdown_settlement", onRun: func(ctx context.Context, task *model.SystemTask, runnerID string) {
		close(entered)
		<-ctx.Done()
		close(canceled)
		<-release
		_ = model.IncreaseUserQuota(1, 100, false)
		_ = model.FinishSystemTask(task.TaskID, runnerID, model.SystemTaskStatusSucceeded, nil, "")
	}}
	withSystemTaskRegistry(t, handler)
	t.Cleanup(func() {
		unblock()
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		require.NoError(t, StopSystemTaskRunner(ctx))
		systemTaskRunner.mu.Lock()
		systemTaskRunner.cancel, systemTaskRunner.done, systemTaskRunner.stopped = nil, nil, false
		systemTaskRunner.mu.Unlock()
		common.IsMasterNode = oldMaster
	})
	first, err := model.CreateSystemTask(handler.taskType, nil, nil)
	require.NoError(t, err)
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	StartSystemTaskRunner()
	select {
	case <-entered:
	case <-ctx.Done():
		t.Fatal("runner did not claim settlement")
	}

	expired, stop := context.WithCancel(ctx)
	stop()
	require.ErrorIs(t, StopSystemTaskRunner(expired), context.Canceled)
	select {
	case <-canceled:
	case <-ctx.Done():
		t.Fatal("runner did not cancel handler")
	}
	done := make(chan error, 1)
	go func() { done <- StopSystemTaskRunner(ctx) }()
	StartSystemTaskRunner() // A concurrent startup cannot re-enable claims.
	select {
	case err := <-done:
		t.Fatalf("stop returned before settlement: %v", err)
	default:
	}
	unblock()
	require.NoError(t, <-done)
	require.NoError(t, StopSystemTaskRunner(expired))
	var user model.User
	require.NoError(t, model.DB.First(&user, 1).Error)
	assert.Equal(t, 1000, user.Quota)
	finished, err := model.GetSystemTaskByTaskID(first.TaskID)
	require.NoError(t, err)
	assert.Equal(t, model.SystemTaskStatusSucceeded, finished.Status)
	second, _, err := EnqueueSystemTask(handler.taskType, nil)
	require.NoError(t, err)
	StartSystemTaskRunner()
	require.NoError(t, StopSystemTaskRunner(ctx))
	pending, err := model.GetSystemTaskByTaskID(second.TaskID)
	require.NoError(t, err)
	assert.Equal(t, model.SystemTaskStatusPending, pending.Status)
}

type stubOnDemandHandler struct {
	taskType string
	onRun    func(ctx context.Context, task *model.SystemTask, runnerID string)
}

func (h *stubOnDemandHandler) Type() string { return h.taskType }

func (h *stubOnDemandHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	if h.onRun != nil {
		h.onRun(ctx, task, runnerID)
	}
}

func TestQueuedCommissionTasksDrainConcurrentlyWithoutDrops(t *testing.T) {
	truncate(t)
	oldMaster := common.IsMasterNode
	oldCommissionEnabled := common.CommissionEnabled
	oldOnConsumeLog := model.OnConsumeLogRecorded
	common.IsMasterNode = true
	common.CommissionEnabled = true

	var (
		processedMu sync.Mutex
		processed   = map[int64]int{}
	)
	onDemandHandler := &stubOnDemandHandler{
		taskType: model.SystemTaskTypeCommissionProcess,
		onRun: func(_ context.Context, task *model.SystemTask, runnerID string) {
			var req CommissionRequest
			err := task.DecodePayload(&req)
			if err == nil {
				processedMu.Lock()
				processed[req.LogID]++
				processedMu.Unlock()
			}
			_ = model.FinishSystemTask(task.TaskID, runnerID, model.SystemTaskStatusSucceeded, nil, "")
		},
	}
	zeroIntervalScheduled := &stubScheduledHandler{
		taskType: "test_zero_interval",
		enabled:  true,
		interval: 0,
	}
	withSystemTaskRegistry(t, onDemandHandler, zeroIntervalScheduled)

	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		require.NoError(t, StopSystemTaskRunner(ctx))
		systemTaskRunner.mu.Lock()
		systemTaskRunner.cancel, systemTaskRunner.done, systemTaskRunner.stopped = nil, nil, false
		systemTaskRunner.mu.Unlock()
		common.IsMasterNode = oldMaster
		common.CommissionEnabled = oldCommissionEnabled
		model.OnConsumeLogRecorded = oldOnConsumeLog
	})

	// Neither an on-demand handler nor a zero-interval scheduled handler should
	// have spurious tasks created by the periodic scheduler.
	runSystemTaskScheduler()
	assert.Equal(t, int64(0), countSystemTasks(t, model.SystemTaskTypeCommissionProcess))
	assert.Equal(t, int64(0), countSystemTasks(t, zeroIntervalScheduled.taskType))

	InitCommission()
	require.NotNil(t, model.OnConsumeLogRecorded)

	const totalTasks = 10
	var wg sync.WaitGroup
	for i := range totalTasks {
		logID := int64(i + 1)
		wg.Go(func() {
			model.OnConsumeLogRecorded(logID, 42, "gpt-4o", 500)
		})
	}
	wg.Wait()

	require.Equal(t, int64(totalTasks), countSystemTasks(t, model.SystemTaskTypeCommissionProcess))

	StartSystemTaskRunner()
	require.Eventually(t, func() bool {
		processedMu.Lock()
		defer processedMu.Unlock()
		return len(processed) == totalTasks
	}, 3*time.Second, 20*time.Millisecond, "all queued commission tasks must drain immediately without waiting for idle ticks")

	processedMu.Lock()
	defer processedMu.Unlock()
	for i := range totalTasks {
		assert.Equal(t, 1, processed[int64(i+1)], "log_id=%d must be processed exactly once", i+1)
	}
}
