import React, { useState } from 'react';
import { ExecutionResult } from '../App';
import './TestResults.css';

interface TestResultsProps {
  results: ExecutionResult;
}

const TestResults: React.FC<TestResultsProps> = ({ results }) => {
  const [expandedCode, setExpandedCode] = useState<string | null>(null);

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'passed':
        return '✓';
      case 'failed':
        return '✗';
      case 'error':
        return '⚠';
      default:
        return '•';
    }
  };

  const getStatusClass = (status: string) => {
    return `status-${status}`;
  };

  const copyToClipboard = (code: string) => {
    navigator.clipboard.writeText(code);
  };

  return (
    <div className="test-results">
      <div className="results-header">
        <h2>Test Results</h2>
      </div>

      <div className="summary">
        <div className={`summary-item ${results.summary.passed > 0 ? 'passed' : ''}`}>
          <span className="label">Passed</span>
          <span className="value">{results.summary.passed}</span>
        </div>
        <div className={`summary-item ${results.summary.failed > 0 ? 'failed' : ''}`}>
          <span className="label">Failed</span>
          <span className="value">{results.summary.failed}</span>
        </div>
        <div className={`summary-item ${results.summary.errors > 0 ? 'error' : ''}`}>
          <span className="label">Errors</span>
          <span className="value">{results.summary.errors}</span>
        </div>
        <div className="summary-item">
          <span className="label">Total</span>
          <span className="value">{results.summary.total}</span>
        </div>
      </div>

      <div className="feature-info">
        <strong>Feature:</strong> {results.feature}
      </div>

      <div className="scenarios">
        {results.results.map((scenario, scenarioIndex) => (
          <div key={scenarioIndex} className={`scenario ${getStatusClass(scenario.status)}`}>
            <div className="scenario-header">
              <span className={`scenario-status ${getStatusClass(scenario.status)}`}>
                {getStatusIcon(scenario.status)}
              </span>
              <span className="scenario-name">{scenario.message}</span>
              <span className="scenario-duration">{scenario.duration}ms</span>
            </div>

            {scenario.stepResults.length > 0 && (
              <div className="steps">
                {scenario.stepResults.map((step, stepIndex) => (
                  <div key={stepIndex} className={`step ${getStatusClass(step.status)}`}>
                    <div className="step-content">
                      <span className={`step-status ${getStatusClass(step.status)}`}>
                        {getStatusIcon(step.status)}
                      </span>
                      <span className="step-keyword">{step.keyword}</span>
                      <span className="step-text">{step.step}</span>
                    </div>

                    {step.message && (
                      <div className="step-message">{step.message}</div>
                    )}

                    {step.error && (
                      <div className="step-error">{step.error}</div>
                    )}

                    {step.playwrightCode && step.status === 'passed' && (
                      <div className="playwright-code-section">
                        <button 
                          className="code-toggle-btn"
                          onClick={() => setExpandedCode(expandedCode === `${scenarioIndex}-${stepIndex}` ? null : `${scenarioIndex}-${stepIndex}`)}
                        >
                          {expandedCode === `${scenarioIndex}-${stepIndex}` ? '▼' : '▶'} 
                          📝 View Generated Playwright Code
                        </button>
                        
                        {expandedCode === `${scenarioIndex}-${stepIndex}` && (
                          <div className="code-display">
                            <div className="code-header">
                              <span className="code-explanation">{step.codeExplanation}</span>
                              <button 
                                className="copy-btn"
                                onClick={() => copyToClipboard(step.playwrightCode || '')}
                                title="Copy to clipboard"
                              >
                                📋 Copy
                              </button>
                            </div>
                            <pre className="code-block">
                              <code>{step.playwrightCode}</code>
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export default TestResults;
