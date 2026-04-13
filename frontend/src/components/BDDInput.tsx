import React from 'react';
import './BDDInput.css';

interface BDDInputProps {
  value: string;
  onChange: (value: string) => void;
  onExecute: () => void;
  onClear: () => void;
  isLoading: boolean;
  isBackendConnected: boolean;
}

const sampleBDD = `Navigate to https://example.com
Wait for the page to load
Click on the main heading
Assert should see Example Domain`;

const BDDInput: React.FC<BDDInputProps> = ({
  value,
  onChange,
  onExecute,
  onClear,
  isLoading,
  isBackendConnected
}) => {
  const handleUseSample = () => {
    onChange(sampleBDD);
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    onChange(e.target.value);
  };

  return (
    <div className="bdd-input">
      <div className="input-header">
        <h2>BDD Scenarios</h2>
        <div className="input-actions">
          <button
            className="btn btn-secondary"
            onClick={handleUseSample}
            disabled={isLoading}
            title="Load sample BDD content"
          >
            📋 Sample
          </button>
          <button
            className="btn btn-danger"
            onClick={onClear}
            disabled={isLoading}
            title="Clear all content"
          >
            🗑️ Clear
          </button>
        </div>
      </div>

      <div className="instructions">
        <p>Enter your test instructions (any format accepted!):</p>
        <ul>
          <li><strong>Navigate:</strong> "open https://example.com" or "go to google.com"</li>
          <li><strong>Click:</strong> "click login button" or "tap submit"</li>
          <li><strong>Fill:</strong> "fill email with user@test.com" or "enter password: secret123"</li>
          <li><strong>Wait:</strong> "wait for success message" or "wait for 2 seconds"</li>
          <li><strong>Assert:</strong> "verify success text" or "should see Welcome"</li>
          <li><strong>Plain English:</strong> Any instruction line is accepted!</li>
        </ul>
      </div>

      <textarea
        className="bdd-textarea"
        value={value}
        onChange={handleChange}
        placeholder={`Open https://example.com
Wait for page to load
Click on Login button
Fill email field with user@test.com
Click on Submit button
Verify success message appears`}
        disabled={isLoading}
      />

      <div className="input-footer">
        <span className="char-count">{value.length} characters</span>
        <button
          className={`btn btn-primary ${!isBackendConnected ? 'disabled' : ''}`}
          onClick={onExecute}
          disabled={isLoading || !isBackendConnected || !value.trim()}
          title={!isBackendConnected ? 'Backend is not connected' : 'Execute tests'}
        >
          {isLoading ? '⏳ Executing...' : '▶️ Execute Tests'}
        </button>
      </div>
    </div>
  );
};

export default BDDInput;
