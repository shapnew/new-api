// FoxAPI QQ群悬浮卡片 - 可拖动
(function() {
  'use strict';

  var CARD_KEY = 'foxapi_qq_card_pos';
  var HIDDEN_KEY = 'foxapi_qq_card_hidden';
  var isDragging = false;
  var dragOffsetX = 0, dragOffsetY = 0;

  function createCard() {
    if (localStorage.getItem(HIDDEN_KEY) === '1') {
      createReopenBtn();
      return;
    }

    var card = document.createElement('div');
    card.id = 'qq-group-card';
    card.innerHTML =
      '<div id="qq-drag-handle" style="cursor:move;padding:8px 12px;background:linear-gradient(135deg,#12b7f5,#0d8bd9);color:#fff;border-radius:12px 12px 0 0;font-size:13px;font-weight:600;display:flex;justify-content:space-between;align-items:center;user-select:none;-webkit-user-select:none;">' +
        '<span>💬 QQ 群交流</span>' +
        '<span id="qq-card-close" style="cursor:pointer;font-size:18px;line-height:1;opacity:.8;" title="关闭">×</span>' +
      '</div>' +
      '<div style="padding:12px;text-align:center;background:#fff;border-radius:0 0 12px 12px;">' +
        '<img src="/images/qq-group-qr.jpg" alt="QQ群二维码" style="width:160px;height:160px;border-radius:8px;border:1px solid #eee;" />' +
        '<div style="margin-top:8px;font-size:12px;color:#666;">群号：1104376762</div>' +
        '<div style="margin-top:4px;font-size:11px;color:#999;">扫码或搜索群号加入</div>' +
      '</div>';

    card.style.cssText =
      'position:fixed;z-index:99999;width:200px;' +
      'background:#fff;border-radius:12px;' +
      'box-shadow:0 4px 24px rgba(0,0,0,.15);' +
      'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;' +
      'transition:box-shadow .2s;overflow:hidden;';

    var saved = localStorage.getItem(CARD_KEY);
    if (saved) {
      try {
        var pos = JSON.parse(saved);
        card.style.left = pos.x + 'px';
        card.style.top = pos.y + 'px';
      } catch(e) {
        setDefaultPos(card);
      }
    } else {
      setDefaultPos(card);
    }

    document.body.appendChild(card);

    document.getElementById('qq-card-close').addEventListener('click', function(e) {
      e.stopPropagation();
      card.remove();
      localStorage.setItem(HIDDEN_KEY, '1');
      createReopenBtn();
    });

    var handle = document.getElementById('qq-drag-handle');
    handle.addEventListener('mousedown', function(e) {
      if (e.target.id === 'qq-card-close') return;
      startDrag(e, card);
    });
    handle.addEventListener('touchstart', function(e) {
      if (e.target.id === 'qq-card-close') return;
      startDrag(e.touches[0], card);
    }, { passive: false });
  }

  function setDefaultPos(el) {
    el.style.left = (window.innerWidth - 220) + 'px';
    el.style.top = (window.innerHeight - 310) + 'px';
  }

  function startDrag(e, card) {
    isDragging = true;
    var rect = card.getBoundingClientRect();
    dragOffsetX = e.clientX - rect.left;
    dragOffsetY = e.clientY - rect.top;
    card.style.transition = 'none';
    card.style.right = 'auto';
    card.style.bottom = 'auto';
  }

  function endDrag() {
    if (!isDragging) return;
    isDragging = false;
    var card = document.getElementById('qq-group-card');
    if (!card) return;
    card.style.transition = 'box-shadow .2s';
    localStorage.setItem(CARD_KEY, JSON.stringify({
      x: parseInt(card.style.left),
      y: parseInt(card.style.top)
    }));
  }

  function createReopenBtn() {
    if (document.getElementById('qq-reopen-btn')) return;
    var btn = document.createElement('div');
    btn.id = 'qq-reopen-btn';
    btn.innerHTML = '💬';
    btn.title = '打开 QQ 群';
    btn.style.cssText =
      'position:fixed;bottom:20px;right:20px;z-index:99999;' +
      'width:44px;height:44px;border-radius:50%;' +
      'background:linear-gradient(135deg,#12b7f5,#0d8bd9);' +
      'color:#fff;font-size:22px;display:flex;align-items:center;justify-content:center;' +
      'cursor:pointer;box-shadow:0 2px 12px rgba(0,0,0,.2);' +
      'transition:transform .2s;user-select:none;';
    btn.onmouseenter = function() { btn.style.transform = 'scale(1.1)'; };
    btn.onmouseleave = function() { btn.style.transform = 'scale(1)'; };
    btn.addEventListener('click', function() {
      localStorage.removeItem(HIDDEN_KEY);
      btn.remove();
      createCard();
    });
    document.body.appendChild(btn);
  }

  document.addEventListener('mousemove', function(e) {
    if (!isDragging) return;
    var card = document.getElementById('qq-group-card');
    if (!card) return;
    var x = e.clientX - dragOffsetX;
    var y = e.clientY - dragOffsetY;
    x = Math.max(0, Math.min(window.innerWidth - 200, x));
    y = Math.max(0, Math.min(window.innerHeight - 60, y));
    card.style.left = x + 'px';
    card.style.top = y + 'px';
  });
  document.addEventListener('touchmove', function(e) {
    if (!isDragging) return;
    e.preventDefault();
    var t = e.touches[0];
    var card = document.getElementById('qq-group-card');
    if (!card) return;
    var x = t.clientX - dragOffsetX;
    var y = t.clientY - dragOffsetY;
    x = Math.max(0, Math.min(window.innerWidth - 200, x));
    y = Math.max(0, Math.min(window.innerHeight - 60, y));
    card.style.left = x + 'px';
    card.style.top = y + 'px';
  }, { passive: false });
  document.addEventListener('mouseup', endDrag);
  document.addEventListener('touchend', endDrag);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() { setTimeout(createCard, 500); });
  } else {
    setTimeout(createCard, 500);
  }
})();
