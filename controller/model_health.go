package controller

import (
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/model"
	modelhealth "github.com/QuantumNous/new-api/pkg/model_health"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
	"github.com/samber/lo"
)

// GetModelHealthSummary returns status bars reflecting customer calls when
// present and scheduled checks for hours without calls, limited to models visible
// to this visitor in the model square.
func GetModelHealthSummary(c *gin.Context) {
	activeGroups := append(lo.Keys(ratio_setting.GetGroupRatioCopy()), "auto")
	summary, err := modelhealth.QuerySummary(time.Now(), activeGroups)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}

	group := ""
	if userId, exists := c.Get("id"); exists {
		if user, err := model.GetUserCache(userId.(int)); err == nil {
			group = user.Group
		}
	}
	pricing := filterPricingByUsableGroups(model.GetPricing(), service.GetUserUsableGroups(group))
	allowed := make(map[string]struct{}, len(pricing))
	for _, item := range pricing {
		allowed[item.ModelName] = struct{}{}
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    summary.Visible(allowed),
	})
}
