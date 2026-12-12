import { useEffect, useReducer, useState } from 'react';
import { Stepper } from './components/Stepper.jsx';
import { STEPS } from './lib/steps.js';
import { BillStep } from './components/BillStep.jsx';
import { PeopleStep } from './components/PeopleStep.jsx';
import { ClaimStep } from './components/ClaimStep.jsx';
import { ResultsStep } from './components/ResultsStep.jsx';
import { billReducer, initialBill, stepErrors, loadDraft, saveDraft, clearDraft } from './lib/billReducer.js';
import { sampleBill } from './lib/sampleBill.js';

const NEXT_LABEL = { bill: 'Next: people', people: 'Next: claim items', claim: 'Split the bill' };

// read the saved draft once, when the page loads
const draft = loadDraft();

export default function App() {
  const [bill, dispatch] = useReducer(billReducer, draft?.bill ?? initialBill);
  const [step, setStep] = useState(STEPS.some((s) => s.key === draft?.step) ? draft.step : 'bill');
  const [showErrors, setShowErrors] = useState(false);

  // save every change, so a refresh / closed tab / phone call doesn't lose the bill
  useEffect(() => saveDraft(bill, step), [bill, step]);

  const index = STEPS.findIndex((s) => s.key === step);
  const errors = stepErrors(step, bill);

  function go(key) {
    setShowErrors(false);
    setStep(key);
    window.scrollTo({ top: 0 });
  }

  function next() {
    if (errors.length > 0) {
      setShowErrors(true);
      return;
    }
    go(STEPS[index + 1].key);
  }

  function startOver() {
    if (bill.items.length > 0 && !window.confirm('Clear this bill and start over?')) return;
    clearDraft();
    dispatch({ type: 'reset' });
    go('bill');
  }

  return (
    <div className="app">
      <header className="topbar">
        <h1>Bill Splitter</h1>
        <div className="topbar__actions">
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              dispatch({ type: 'load', bill: sampleBill });
              go('bill');
            }}
          >
            Load sample
          </button>
          <button type="button" className="link-btn" onClick={startOver}>
            Start over
          </button>
        </div>
      </header>

      <Stepper current={step} onGo={go} />

      <main>
        {step === 'bill' && <BillStep bill={bill} dispatch={dispatch} />}
        {step === 'people' && <PeopleStep bill={bill} dispatch={dispatch} />}
        {step === 'claim' && <ClaimStep bill={bill} dispatch={dispatch} />}
        {step === 'results' && <ResultsStep bill={bill} />}
      </main>

      <footer className="nav">
        {showErrors && errors.length > 0 && (
          <ul className="nav__errors" role="alert">
            {errors.map((e) => <li key={e}>{e}</li>)}
          </ul>
        )}
        <div className="nav__buttons">
          {index > 0 && (
            <button type="button" className="btn btn--ghost" onClick={() => go(STEPS[index - 1].key)}>
              ← Back
            </button>
          )}
          {step !== 'results' ? (
            <button type="button" className="btn btn--primary" onClick={next}>
              {NEXT_LABEL[step]} →
            </button>
          ) : (
            <button type="button" className="btn btn--primary" onClick={() => go('claim')}>
              Edit claims
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
