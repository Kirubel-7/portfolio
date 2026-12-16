// Angles in radians, time in seconds. Torques are normalized to the object's inertia.
export interface PendulumOptions {
	stiffness: number;
	damping: number;
	inertia: number;
	maxAngle: number;
	maxSpeed: number;
	initialImpulse: number;
	hoverImpulse: number;
	tapImpulse: number;
}

const presets: Record<string, PendulumOptions> = {
	wood: {
		stiffness: 64, damping: 4.8, inertia: 2, maxAngle: 0.13, maxSpeed: 1,
		initialImpulse: 0.38, hoverImpulse: 0.24, tapImpulse: 0.72,
	},
	paper: {
		stiffness: 60, damping: 2.9, inertia: 1, maxAngle: 0.19, maxSpeed: 1.8,
		initialImpulse: -0.36, hoverImpulse: 0.24, tapImpulse: 0.72,
	},
};

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

// Semi-implicit Euler with bounded substeps, including after a suspended tab resumes.
class Pendulum {
	angle = 0;
	speed = 0;

	constructor(readonly options: PendulumOptions) {}

	step(seconds: number) {
		const { stiffness, damping, inertia, maxSpeed, maxAngle } = this.options;
		const count = Math.max(1, Math.ceil(seconds * 120));
		const dt = seconds / count;
		for (let i = 0; i < count; i++) {
			const torque = -stiffness * Math.sin(this.angle) - damping * this.speed;
			this.speed = clamp(this.speed + torque / inertia * dt, maxSpeed);
			this.angle += this.speed * dt;
			if (Math.abs(this.angle) >= maxAngle) {
				this.angle = clamp(this.angle, maxAngle);
				this.speed = 0;
			}
		}
		return Math.abs(this.angle) > 0.0008 || Math.abs(this.speed) > 0.005;
	}
}

function mount(root: HTMLElement | SVGSVGElement) {
	const assembly = root.querySelector<HTMLElement | SVGGElement>('.assembly')!;
	const defaults = presets[root.dataset.pendulum!];
	const options: PendulumOptions = { ...defaults, ...JSON.parse(root.dataset.physics || '{}') };
	options.inertia = Math.max(0.1, options.inertia);
	options.stiffness = Math.min(250, Math.max(1, options.stiffness));
	options.damping = Math.min(15, Math.max(0.5, options.damping));
	options.maxSpeed = Math.min(3, Math.max(0, options.maxSpeed));
	const maxAngle = Math.min(0.28, Math.max(0, options.maxAngle));
	const motion = new Pendulum(options);
	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	const controller = new AbortController();
	const { signal } = controller;
	let frame = 0;
	let lastTime = 0;
	let drag: { id: number; x: number; y: number; start: number; radius: number; time: number; moved: boolean } | undefined;

	function paint() {
		assembly.style.setProperty('--swing', motion.angle + 'rad');
	}

	// Leave room for the lower corners, including the paper's built-in tilt.
	function resize() {
		const box = root.getBoundingClientRect();
		const room = Math.min(box.left, document.documentElement.clientWidth - box.right);
		const tilt = root.dataset.pendulum === 'paper' ? 2 * Math.PI / 180 : 0;
		options.maxAngle = Math.max(0, Math.min(maxAngle, room / box.height - tilt));
		motion.angle = clamp(motion.angle, options.maxAngle);
		if (frame || drag) paint();
	}

	function reset() {
		cancelAnimationFrame(frame);
		frame = 0;
		if (drag && root.hasPointerCapture(drag.id)) root.releasePointerCapture(drag.id);
		drag = undefined;
		motion.angle = motion.speed = 0;
		assembly.style.removeProperty('--swing');
	}

	function tick(now: number) {
		const elapsed = Math.max(0, Math.min((now - lastTime) / 1000, 0.1));
		lastTime = now;
		if (!motion.step(elapsed)) return reset();
		paint();
		frame = requestAnimationFrame(tick);
	}

	function impulse(amount: number) {
		if (reduced.matches || drag) return;
		motion.speed = clamp(motion.speed + amount / options.inertia, options.maxSpeed);
		if (!frame) {
			lastTime = performance.now();
			frame = requestAnimationFrame(tick);
		}
	}

	function direction(event: PointerEvent) {
		const rect = root.getBoundingClientRect();
		return event.clientX < rect.left + rect.width / 2 ? 1 : -1;
	}

	// Listen on the stationary frame, not the swinging surface.
	function enter(event: PointerEvent) {
		const box = root.getBoundingClientRect();
		if (event.pointerType === 'mouse' && !event.buttons &&
			event.clientX >= box.left && event.clientX <= box.right &&
			event.clientY >= box.top && event.clientY <= box.bottom) {
			impulse(direction(event) * options.hoverImpulse);
		}
	}

	function down(event: PointerEvent) {
		if (reduced.matches || drag || !event.isPrimary || event.button !== 0) return;
		if ((event.target as Element).closest('blockquote, figcaption, text, .nail')) return;
		cancelAnimationFrame(frame);
		frame = 0;
		motion.speed = 0;
		const nail = root.querySelector('.nail')!.getBoundingClientRect();
		drag = {
			id: event.pointerId, x: event.clientX, y: event.clientY, start: motion.angle,
			radius: Math.max(50, event.clientY - nail.top - nail.height / 2),
			time: event.timeStamp, moved: false,
		};
		root.setPointerCapture(event.pointerId);
	}

	function move(event: PointerEvent) {
		if (!drag || event.pointerId !== drag.id) return;
		const dx = event.clientX - drag.x;
		if (!drag.moved && Math.abs(dx) < 4) return;
		drag.moved = true;
		const angle = clamp(drag.start - Math.atan2(dx, drag.radius), options.maxAngle);
		const dt = Math.max(0.008, (event.timeStamp - drag.time) / 1000);
		motion.speed = clamp((angle - motion.angle) / dt, options.maxSpeed);
		motion.angle = angle;
		drag.time = event.timeStamp;
		paint();
	}

	function release(event: PointerEvent) {
		if (!drag || event.pointerId !== drag.id) return;
		const tap = event.type === 'pointerup' && !drag.moved && Math.abs(event.clientY - drag.y) < 6;
		if (event.type !== 'pointerup' || event.timeStamp - drag.time > 80) motion.speed = 0;
		drag = undefined;
		impulse(tap ? direction(event) * options.tapImpulse : 0);
	}

	const observer = new ResizeObserver(resize);
	observer.observe(root);
	window.addEventListener('resize', resize, { signal });
	resize();
	for (const [name, handler] of Object.entries({
		pointerenter: enter, pointerdown: down, pointermove: move,
		pointerup: release, pointercancel: release, lostpointercapture: release,
	})) {
		root.addEventListener(name, handler as EventListener, { signal });
	}
	reduced.addEventListener('change', reset, { signal });
	function dispose() {
		reset();
		observer.disconnect();
		controller.abort();
	}
	window.addEventListener('pagehide', event => event.persisted ? reset() : dispose(), { signal });
	document.addEventListener('astro:before-swap', dispose, { once: true, signal });
	impulse(options.initialImpulse);
}

document.querySelectorAll<HTMLElement | SVGSVGElement>('[data-pendulum]').forEach(mount);
