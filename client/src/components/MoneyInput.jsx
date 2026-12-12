import { useState } from 'react';
import { paiseToInput, parseRupees } from '../lib/money.js';

/**
 * A rupee input that reports PAISE (or null when empty or invalid).
 * While typing, it shows exactly what you typed ("245.5"); when you leave
 * the box, it tidies up to "245.50".
 */
export function MoneyInput({ value, onChange, placeholder = '0.00', ...rest }) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);

  return (
    <div className="money-input">
      <span className="money-input__symbol">₹</span>
      <input
        {...rest}
        type="text"
        inputMode="decimal"
        placeholder={placeholder}
        value={focused ? text : paiseToInput(value)}
        onFocus={() => {
          setText(paiseToInput(value));
          setFocused(true);
        }}
        onChange={(e) => {
          setText(e.target.value);
          onChange(parseRupees(e.target.value));
        }}
        onBlur={() => setFocused(false)}
      />
    </div>
  );
}
