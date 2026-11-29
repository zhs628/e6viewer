import { animate, motionValue, springValue } from 'motion';

const spring = { stiffness:500, damping:40, mass:.75 };
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function mountCategoryTabs(row, reducedMotion) {
  const buttons = [...row.querySelectorAll('button')];
  const indicator = row.querySelector('.category-indicator');
  const playlists = row.classList.contains('category-tabs-playlists');
  let selected = Math.max(0, buttons.findIndex(button => button.getAttribute('aria-pressed') === 'true'));
  let boxes = [];
  let chromeTarget = 0;
  let switching = false;
  const position = springValue(selected, spring);
  const chrome = springValue(0, spring);
  const topOffset = springValue(0, spring);

  function paint(value) {
    if (!boxes.length) return;
    const page = clamp(value, 0, boxes.length - 1);
    const start = Math.floor(page);
    const end = Math.ceil(page);
    const fraction = page - start;
    const left = boxes[start].left + (boxes[end].left - boxes[start].left) * fraction;
    const width = boxes[start].width + (boxes[end].width - boxes[start].width) * fraction;
    if (playlists) {
      indicator.style.transform = 'translate3d(' + left + 'px,0,0) scaleX(' + width + ')';
    } else {
      indicator.style.width = width + 'px';
      indicator.style.transform = 'translate3d(' + left + 'px,0,0)';
    }
    for (const [index, button] of buttons.entries()) {
      button.style.setProperty('--tab-emphasis', Math.max(0, 1 - Math.abs(page - index)));
    }
  }

  function measure() {
    if (!row.clientWidth) return;
    const origin = row.getBoundingClientRect().left;
    boxes = buttons.map(button => {
      const label = playlists ? button.querySelector('.category-name') : button;
      const rect = label.getBoundingClientRect();
      return { left:rect.left - origin, width:rect.width };
    });
    paint(position.get());
    row.dataset.indicatorReady = 'true';
  }

  function syncChrome(value) {
    if (value !== chromeTarget) {
      chromeTarget = value;
      if (!switching) chrome.jump(value);
    }
  }

  position.on('change', paint);
  chrome.on('change', value => row.style.setProperty('--category-progress', value));
  topOffset.on('change', value => row.style.setProperty('--category-offset', '0 ' + value + 'px'));
  const resize = new ResizeObserver(measure);
  resize.observe(row);
  for (const button of buttons) resize.observe(button);
  measure();

  function move(next) {
    if (reducedMotion.matches) position.jump(selected);
    else position.jump(next);
  }

  function settle() {
    if (reducedMotion.matches) position.jump(selected);
    else position.set(selected);
  }

  function switchTo(update) {
    const top = row.getBoundingClientRect().top;
    chrome.stop();
    topOffset.stop();
    switching = true;
    try { update(); }
    finally { switching = false; }

    const next = buttons.findIndex(button => button.getAttribute('aria-pressed') === 'true');
    if (next >= 0) selected = next;
    if (reducedMotion.matches) {
      chrome.jump(chromeTarget);
      topOffset.jump(0);
    } else {
      // Keep the same on-screen position while the incoming scroll offset is restored.
      topOffset.jump(top - row.getBoundingClientRect().top + topOffset.get());
      topOffset.set(0);
      chrome.set(chromeTarget);
    }
    settle();
  }

  return {
    move, settle, switchTo, syncChrome,
    dispose() {
      resize.disconnect();
      position.destroy();
      chrome.destroy();
      topOffset.destroy();
    }
  };
}

export function mountCategorySwipe(viewport, getPage, reducedMotion, cancelTagPress, onSettled = () => {}) {
  const travel = motionValue(0);
  let panel;
  let preview;
  let previewSide = 0;
  let animation;
  let gesture;
  let draggedAt = -Infinity;

  function paint(value) {
    if (panel) panel.style.transform = 'translate3d(' + value * 100 + '%,0,0)';
    if (preview) preview.style.transform = 'translate3d(' + (value + previewSide) * 100 + '%,0,0)';
  }
  travel.on('change', paint);

  function clearPreview() {
    if (!preview) return;
    preview.removeAttribute('data-category-preview');
    preview.style.removeProperty('transform');
    preview.style.removeProperty('top');
    preview = undefined;
  }

  function showPreview(next, side, top) {
    if (preview !== next) clearPreview();
    if (!next) return;
    preview = next;
    previewSide = side;
    preview.dataset.categoryPreview = '';
    preview.style.top = top + 'px';
  }

  function clearTravel() {
    clearPreview();
    panel?.style.removeProperty('transform');
    panel = undefined;
  }

  function finishTravel() {
    clearTravel();
    onSettled();
  }

  function returnToCenter() {
    animation?.stop();
    if (reducedMotion.matches || travel.get() === 0) {
      travel.jump(0);
      finishTravel();
    } else {
      animation = animate(travel, 0, { type:'spring', ...spring, onComplete:finishTravel });
    }
  }

  function change(page, index) {
    if (index < 0 || index >= page.count || index === page.index) return;
    const direction = Math.sign(index - page.index);
    const outgoing = page.panel;
    const main = outgoing.closest('main');
    const oldTop = main.scrollTop;
    const offset = panel === outgoing && Math.sign(travel.get()) === -direction ? travel.get() : 0;
    animation?.stop();
    clearTravel();
    page.tabs.switchTo(() => page.select(index));
    if (reducedMotion.matches) { onSettled(); return; }
    panel = main.querySelector('.category-content:not([hidden])');
    showPreview(outgoing, -direction, main.scrollTop - oldTop);
    updateTravel(direction + offset);
    returnToCenter();
  }

  function begin(target, point, id, timeStamp, touch = false) {
    draggedAt = -Infinity;
    if (target.closest(
      'input, textarea, select, a, [contenteditable], [role="slider"], .tag-suggestions, .history-filter-summary'
    )) return;
    const rail = target.closest('.scene-rail:not(.scene-expanded)');
    if (rail && rail.scrollWidth > rail.clientWidth + 1) return;
    const page = getPage();
    const main = target.closest('main');
    if (!page?.panel || !main?.contains(page.panel)) return;
    const { clientX:x, clientY:y } = point;
    gesture = { page, id, touch, x, y, main, width:viewport.clientWidth, dx:0,
      lastX:x, lastAt:timeStamp, speed:0 };
  }

  viewport.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' && event.isPrimary && event.button === 0) {
      begin(event.target, event, event.pointerId, event.timeStamp);
    }
  });

  function updateTravel(value) {
    if (travel.get() === value) paint(value);
    else travel.jump(value);
  }

  function paintDrag(drag) {
    drag.frame = 0;
    const { page, dx, width } = drag;
    const progress = clamp(-dx / width, -.9, .9);
    const target = clamp(page.index + progress, 0, page.count - 1);
    page.tabs.move(target);
    if (reducedMotion.matches) return;
    const direction = Math.sign(target - page.index);
    if (direction !== drag.direction) {
      drag.direction = direction;
      const index = page.index + direction;
      drag.adjacent = direction && page.panel.parentElement.querySelector(
        '[data-category="' + page.keys[index] + '"]'
      );
      showPreview(drag.adjacent, direction, drag.scrollTop - page.scrollTop(index));
    }
    const movement = drag.adjacent ? -progress : -progress * .24;
    updateTravel(clamp(drag.initialOffset + movement, -.95, .95));
  }

  function recordPoint(drag, event, timeStamp = event.timeStamp) {
    const elapsed = timeStamp - drag.lastAt;
    if (elapsed > 0 && event.clientX !== drag.lastX) {
      const instant = (event.clientX - drag.lastX) / elapsed;
      drag.speed = elapsed > 80 ? instant : drag.speed * .25 + instant * .75;
      drag.lastX = event.clientX;
      drag.lastAt = timeStamp;
    }
    drag.dx = event.clientX - drag.x;
  }

  function lockHorizontal(drag, point) {
    if (drag.locked) return true;
    const dx = Math.abs(point.clientX - drag.x);
    const dy = Math.abs(point.clientY - drag.y);
    if (Math.max(dx, dy) < 8) return false;
    if (dx <= dy * 1.25) {
      // A vertical gesture belongs to the browser until this contact ends.
      gesture = undefined;
      return false;
    }
    drag.locked = true;
    drag.scrollTop = drag.main.scrollTop;
    cancelTagPress();
    animation?.stop();
    const offset = panel === drag.page.panel ? travel.get() : 0;
    clearTravel();
    drag.initialOffset = offset;
    panel = drag.page.panel;
    travel.jump(offset);
    return true;
  }

  function schedulePaint(drag) {
    if (!drag.frame) drag.frame = requestAnimationFrame(() => paintDrag(drag));
  }

  viewport.addEventListener('pointermove', event => {
    const drag = gesture;
    if (!drag || drag.touch || drag.id !== event.pointerId) return;
    const needsCapture = !drag.locked;
    if (!lockHorizontal(drag, event)) return;
    if (needsCapture) viewport.setPointerCapture(event.pointerId);
    for (const sample of event.getCoalescedEvents?.() ?? []) recordPoint(drag, sample);
    recordPoint(drag, event);
    schedulePaint(drag);
  });

  function finish(point, timeStamp, cancelled = false) {
    const drag = gesture;
    if (!drag) return;
    gesture = undefined;
    if (!cancelled && Number.isFinite(point.clientX)) recordPoint(drag, point, timeStamp);
    const { page, dx, width } = drag;
    const threshold = clamp(width * .14, 34, 68);
    const flick = Math.abs(dx) >= 18 && timeStamp - drag.lastAt < 90 &&
      Math.sign(dx) === Math.sign(drag.speed) && Math.abs(drag.speed) >= .36;
    // A busy main thread can receive the release without any intermediate move.
    const horizontal = drag.locked || Math.abs(dx) > Math.abs(point.clientY - drag.y) * 1.25;
    const next = clamp(page.index - Math.sign(dx), 0, page.count - 1);
    const commit = !cancelled && horizontal && next !== page.index && (Math.abs(dx) >= threshold || flick);
    if (!drag.locked && !commit) return;
    if (drag.frame) {
      cancelAnimationFrame(drag.frame);
      if (commit || !cancelled) paintDrag(drag);
    }
    draggedAt = performance.now();
    if (commit) {
      cancelTagPress();
      change(page, next);
    }
    else {
      page.tabs.settle();
      returnToCenter();
    }
  }

  function finishPointer(event, cancelled = false) {
    if (gesture && !gesture.touch && gesture.id === event.pointerId) finish(event, event.timeStamp, cancelled);
  }

  viewport.addEventListener('pointerup', finishPointer);
  viewport.addEventListener('pointercancel', event => finishPointer(event, true));
  viewport.addEventListener('lostpointercapture', event => {
    if (event.target === viewport) finishPointer(event, true);
  });
  viewport.addEventListener('pointerleave', event => {
    if (gesture && !gesture.touch && !gesture.locked && gesture.id === event.pointerId) gesture = undefined;
  });

  viewport.addEventListener('touchstart', event => {
    if (event.touches.length !== 1) {
      if (gesture?.touch) finish(event, event.timeStamp, true);
      return;
    }
    const point = event.changedTouches[0];
    begin(event.target, point, point.identifier, event.timeStamp, true);
  }, { passive:true });

  viewport.addEventListener('touchmove', event => {
    const drag = gesture;
    if (!drag?.touch) return;
    const point = Array.from(event.changedTouches).find(touch => touch.identifier === drag.id);
    if (!point) return;
    if (!event.cancelable) {
      finish(point, event.timeStamp, true);
      return;
    }
    if (!lockHorizontal(drag, point)) return;
    // Once horizontal wins, continue consuming moves even if Y later dominates.
    event.preventDefault();
    recordPoint(drag, point, event.timeStamp);
    schedulePaint(drag);
  }, { passive:false });

  function finishTouch(event) {
    if (!gesture?.touch) return;
    const point = Array.from(event.changedTouches).find(touch => touch.identifier === gesture.id);
    if (point) finish(point, event.timeStamp, event.type === 'touchcancel');
  }
  viewport.addEventListener('touchend', finishTouch, { passive:true });
  viewport.addEventListener('touchcancel', finishTouch, { passive:true });
  viewport.addEventListener('click', event => {
    if (!event.detail || performance.now() - draggedAt > 450) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  return {
    get moving() { return Boolean(gesture?.locked || panel); },
    select(index) {
      const page = getPage();
      if (page?.panel) change(page, index);
    },
    reset() {
      if (gesture?.frame) cancelAnimationFrame(gesture.frame);
      gesture?.page.tabs.settle();
      gesture = undefined;
      animation?.stop();
      travel.jump(0);
      clearTravel();
    }
  };
}
