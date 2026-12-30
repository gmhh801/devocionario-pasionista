// ==========================================================================
// Motor ligero de física fluida (Apple Design — WWDC Designing Fluid Interfaces)
// Resortes interrumpibles con herencia de velocidad, proyección de momento
// y rubber-banding en límites. Cero dependencias externas (~1.8 KB).
// ==========================================================================

const REDUCED_MOTION = () =>
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Resistencia elástica progresiva al pasar un límite (Apple rubberband) */
export function rubberband(overshoot, dimension = 320, constant = 0.55) {
  if (!overshoot) return 0;
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

/** Proyección exponencial de descanso desde velocidad inicial en px/s (Apple project) */
export function projectVelocity(velocityPxPerSec, decelerationRate = 0.998) {
  return (velocityPxPerSec / 1000) * decelerationRate / (1 - decelerationRate);
}

/**
 * Resorte 1D interrumpible basado en parámetros de Apple (dampingRatio, response).
 * Devuelve un controlador con .stop() para cancelar en cualquier cuadro.
 */
export function runSpring({
  from,
  to,
  velocity = 0,
  dampingRatio = 1.0,
  response = 0.34,
  precision = 0.35,
  onUpdate,
  onComplete,
}) {
  if (REDUCED_MOTION() || Math.abs(to - from) < precision && Math.abs(velocity) < 5) {
    onUpdate?.(to);
    onComplete?.();
    return { stop() {}, getValue: () => to, getVelocity: () => 0 };
  }

  const omega = (2 * Math.PI) / Math.max(0.08, response);
  const stiffness = omega * omega;
  const damping = 2 * dampingRatio * omega;

  let x = from;
  let v = velocity;
  let lastTs = performance.now();
  let rafId = null;
  let stopped = false;

  const tick = (now) => {
    if (stopped) return;
    const dt = Math.min(0.032, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;

    // Integración semi-implícita estable (2 subpasos para precisión a 60/120 Hz)
    const subDt = dt * 0.5;
    for (let i = 0; i < 2; i += 1) {
      const force = -stiffness * (x - to) - damping * v;
      v += force * subDt;
      x += v * subDt;
    }

    onUpdate?.(x);

    if (Math.abs(x - to) < precision && Math.abs(v) < 6) {
      x = to;
      v = 0;
      onUpdate?.(to);
      rafId = null;
      onComplete?.();
      return;
    }
    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);

  return {
    stop() {
      stopped = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    },
    getValue: () => x,
    getVelocity: () => v,
  };
}

/**
 * Controlador de hoja modal inferior arrastrable 1:1, interrumpible en vuelo,
 * con rubber-banding hacia arriba y cierre por proyección de velocidad.
 */
export function createDraggableSheet(overlayEl, { onDismiss } = {}) {
  const card = overlayEl?.querySelector('.sheet-card');
  const backdrop = overlayEl?.querySelector('.sheet-backdrop');
  if (!overlayEl || !card || !backdrop) return null;

  let spring = null;
  let currentY = 0;
  let isOpen = false;
  let dragging = false;
  let pointerId = null;
  let startY = 0;
  let startX = 0;
  let dragStartVal = 0;
  let dragCommitted = false;
  let history = [];

  const getHiddenOffset = () => Math.max(card.getBoundingClientRect().height || 420, 320) + 28;

  const renderAt = (y) => {
    currentY = y;
    const h = getHiddenOffset();
    const progress = Math.max(0, Math.min(1, 1 - y / h));
    card.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
    backdrop.style.opacity = String(progress.toFixed(3));
  };

  const stopSpring = () => {
    if (spring) {
      spring.stop();
      spring = null;
    }
  };

  const open = () => {
    stopSpring();
    const wasHidden = overlayEl.hidden;
    overlayEl.hidden = false;
    overlayEl.setAttribute('aria-hidden', 'false');
    isOpen = true;

    if (REDUCED_MOTION()) {
      renderAt(0);
      return;
    }

    const fromY = wasHidden ? getHiddenOffset() : currentY;
    renderAt(fromY);
    spring = runSpring({
      from: fromY,
      to: 0,
      velocity: 0,
      dampingRatio: 1.0,
      response: 0.34,
      onUpdate: renderAt,
      onComplete: () => {
        spring = null;
      },
    });
  };

  const close = ({ velocity = 0 } = {}) => {
    if (!isOpen && overlayEl.hidden) return;
    const liveVel = spring ? spring.getVelocity() : velocity;
    stopSpring();
    isOpen = false;
    overlayEl.setAttribute('aria-hidden', 'true');
    onDismiss?.();

    if (REDUCED_MOTION()) {
      overlayEl.hidden = true;
      card.style.transform = '';
      backdrop.style.opacity = '';
      return;
    }

    const targetY = getHiddenOffset();
    spring = runSpring({
      from: currentY,
      to: targetY,
      velocity: Math.max(0, liveVel),
      dampingRatio: 1.0,
      response: 0.28,
      onUpdate: renderAt,
      onComplete: () => {
        spring = null;
        if (!isOpen) {
          overlayEl.hidden = true;
          card.style.transform = '';
          backdrop.style.opacity = '';
        }
      },
    });
  };

  const computeVelocityY = () => {
    if (history.length < 2) return 0;
    const last = history[history.length - 1];
    let ref = history[0];
    for (let i = history.length - 2; i >= 0; i -= 1) {
      ref = history[i];
      if (last.t - ref.t >= 45) break;
    }
    const dt = (last.t - ref.t) / 1000;
    return dt > 0.004 ? (last.y - ref.y) / dt : 0;
  };

  card.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // No secuestrar inputs, selects o botones interactivos salvo en el tirador
    const inGrabber = Boolean(e.target.closest('.sheet-grabber, .sheet-header'));
    if (!inGrabber && e.target.closest('button, input, select, textarea, a, label')) return;

    // Permitir agarrar la hoja en mitad de una animación (interrumpibilidad §3)
    const canDragScrollTop = inGrabber || card.scrollTop <= 1;
    if (!canDragScrollTop) return;

    pointerId = e.pointerId;
    startY = e.clientY;
    startX = e.clientX;
    dragCommitted = inGrabber;
    dragging = true;
    history = [{ y: e.clientY, t: performance.now() }];

    if (spring) {
      // Interrumpir desde el valor vivo en pantalla
      const liveY = spring.getValue();
      stopSpring();
      isOpen = true;
      overlayEl.setAttribute('aria-hidden', 'false');
      dragStartVal = liveY;
    } else {
      dragStartVal = currentY;
    }

    if (inGrabber) {
      try {
        card.setPointerCapture(pointerId);
      } catch {
        // ignorar
      }
    }
  });

  card.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== pointerId) return;
    const dy = e.clientY - startY;
    const dx = e.clientX - startX;

    if (!dragCommitted) {
      if (Math.abs(dy) < 10 && Math.abs(dx) < 10) return;
      // Si el gesto es horizontal o hacia arriba mientras hay contenido scrolleable, ceder al navegador
      if (Math.abs(dx) > Math.abs(dy) || (dy < 0 && card.scrollTop > 0)) {
        dragging = false;
        pointerId = null;
        return;
      }
      if (dy > 0 && card.scrollTop <= 1) {
        dragCommitted = true;
        try {
          card.setPointerCapture(pointerId);
        } catch {
          // ignorar
        }
      } else {
        dragging = false;
        pointerId = null;
        return;
      }
    }

    const rawY = dragStartVal + dy;
    const nextY = rawY < 0 ? rubberband(rawY, 220, 0.35) : rawY;
    renderAt(nextY);

    const now = performance.now();
    history.push({ y: e.clientY, t: now });
    if (history.length > 6) history.shift();
  });

  const finishDrag = (e) => {
    if (!dragging || e.pointerId !== pointerId) return;
    dragging = false;
    pointerId = null;
    try {
      if (card.hasPointerCapture(e.pointerId)) card.releasePointerCapture(e.pointerId);
    } catch {
      // ignorar
    }

    if (!dragCommitted) return;

    const velY = computeVelocityY();
    const h = getHiddenOffset();
    const projected = currentY + projectVelocity(velY, 0.996);
    const shouldClose = projected > h * 0.34 || (currentY > 75 && velY > 520);

    if (shouldClose) {
      close({ velocity: velY });
    } else {
      spring = runSpring({
        from: currentY,
        to: 0,
        velocity: velY,
        dampingRatio: Math.abs(velY) > 450 ? 0.88 : 1.0,
        response: 0.34,
        onUpdate: renderAt,
        onComplete: () => {
          spring = null;
        },
      });
    }
  };

  card.addEventListener('pointerup', finishDrag);
  card.addEventListener('pointercancel', finishDrag);

  return { open, close, isOpen: () => isOpen };
}

/**
 * Deslizamiento horizontal 1:1 con umbral de histéresis (10px),
 * rubber-banding en los extremos y proyección de velocidad al soltar.
 */
export function attachHorizontalSwipe(el, { canPrev = () => true, canNext = () => true, onPrev, onNext } = {}) {
  if (!el) return;

  let spring = null;
  let active = false;
  let committed = false;
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let offsetX = 0;
  let history = [];

  const renderX = (x) => {
    offsetX = x;
    el.style.transform = x === 0 ? '' : `translate3d(${x.toFixed(2)}px, 0, 0)`;
  };

  const computeVelX = () => {
    if (history.length < 2) return 0;
    const last = history[history.length - 1];
    let ref = history[0];
    for (let i = history.length - 2; i >= 0; i -= 1) {
      ref = history[i];
      if (last.t - ref.t >= 45) break;
    }
    const dt = (last.t - ref.t) / 1000;
    return dt > 0.004 ? (last.x - ref.x) / dt : 0;
  };

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.target.closest('button, input, textarea, select, a, .bead-btn')) return;
    if (spring) {
      spring.stop();
      spring = null;
    }
    active = true;
    committed = false;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    history = [{ x: e.clientX, t: performance.now() }];
  });

  el.addEventListener('pointermove', (e) => {
    if (!active || e.pointerId !== pointerId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (!committed) {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      if (Math.abs(dy) >= Math.abs(dx)) {
        active = false;
        pointerId = null;
        return;
      }
      committed = true;
      try {
        el.setPointerCapture(pointerId);
      } catch {
        // ignorar
      }
    }

    const w = el.clientWidth || 320;
    let applied = dx;
    if ((dx > 0 && !canPrev()) || (dx < 0 && !canNext())) {
      applied = rubberband(dx, w * 0.42, 0.45);
    }
    renderX(applied);

    history.push({ x: e.clientX, t: performance.now() });
    if (history.length > 6) history.shift();
  });

  const endSwipe = (e) => {
    if (!active || e.pointerId !== pointerId) return;
    active = false;
    pointerId = null;
    try {
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    } catch {
      // ignorar
    }
    if (!committed) return;

    const velX = computeVelX();
    const projected = offsetX + projectVelocity(velX, 0.996);
    const threshold = Math.min(54, (el.clientWidth || 320) * 0.14);
    const quickFlick = Math.abs(velX) > 260 && Math.abs(offsetX) > 18;

    if ((projected < -threshold || (quickFlick && velX < 0)) && canNext()) {
      renderX(0);
      onNext?.();
      return;
    }
    if ((projected > threshold || (quickFlick && velX > 0)) && canPrev()) {
      renderX(0);
      onPrev?.();
      return;
    }

    // Rebotar suavemente al centro (rubber-band settle)
    spring = runSpring({
      from: offsetX,
      to: 0,
      velocity: velX * 0.5,
      dampingRatio: 0.9,
      response: 0.3,
      onUpdate: renderX,
      onComplete: () => {
        spring = null;
        el.style.transform = '';
      },
    });
  };

  el.addEventListener('pointerup', endSwipe);
  el.addEventListener('pointercancel', endSwipe);
}
