import { STEPS } from '../lib/steps.js';

/** Progress bar at the top. You can jump back to any earlier step. */
export function Stepper({ current, onGo }) {
  const currentIndex = STEPS.findIndex((s) => s.key === current);

  return (
    <ol className="stepper">
      {STEPS.map((step, i) => {
        const state = i < currentIndex ? 'done' : i === currentIndex ? 'current' : 'todo';
        return (
          <li key={step.key} className={`stepper__step stepper__step--${state}`}>
            <button
              type="button"
              disabled={i >= currentIndex}
              onClick={() => onGo(step.key)}
              aria-current={state === 'current' ? 'step' : undefined}
            >
              <span className="stepper__num">{state === 'done' ? '✓' : i + 1}</span>
              {step.label}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
