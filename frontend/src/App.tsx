import React, { useState } from 'react';
import axios from 'axios';
import './App.css';
import BDDInput from './components/BDDInput';
import TestResults from './components/TestResults';
import StatusBar from './components/StatusBar';
import FrameworkSetup from './components/FrameworkSetup';
import TestFileGenerator from './components/TestFileGenerator';

export interface ExecutionResult {
  feature: string;
  framework?: any;
  summary: {
    total: number;
    passed: number;
    failed: number;
    errors: number;
  };
  results: Array<{
    status: 'passed' | 'failed' | 'error';
    message: string;
    stepResults: Array<{
      step: string;
      keyword: string;
      status: 'passed' | 'failed' | 'error';
      message?: string;
      error?: string;
      playwrightCode?: string;
      codeExplanation?: string;
    }>;
    duration: number;
  }>;
}

function App() {
  const [bddContent, setBddContent] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<ExecutionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [backendStatus, setBackendStatus] = useState<'connected' | 'disconnected'>('disconnected');
  const [framework, setFramework] = useState<any>(null);
  const [showFrameworkSetup, setShowFrameworkSetup] = useState(false);

  const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || 'http://localhost:3001';

  // Check backend health on mount
  React.useEffect(() => {
    const checkHealth = async () => {
      try {
        await axios.get(`${BACKEND_URL}/api/health`, { timeout: 5000 });
        setBackendStatus('connected');
      } catch {
        setBackendStatus('disconnected');
      }
    };

    checkHealth();
    const interval = setInterval(checkHealth, 5000); // Check every 5 seconds
    return () => clearInterval(interval);
  }, [BACKEND_URL]);

  const collectPlaywrightCode = (executionResult: ExecutionResult) => {
    const steps: Array<{ step: string; code: string }> = [];
    
    for (const scenario of executionResult.results) {
      if (scenario.status === 'passed') {
        for (const step of scenario.stepResults) {
          if (step.status === 'passed' && step.playwrightCode) {
            steps.push({
              step: step.step,
              code: step.playwrightCode
            });
          }
        }
      }
    }
    
    return steps;
  };

  const handleExecute = async () => {
    if (!bddContent.trim()) {
      setError('Please enter BDD content');
      return;
    }

    if (!backendStatus || backendStatus === 'disconnected') {
      setError('Backend is not connected');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await axios.post(`${BACKEND_URL}/api/execute`, {
        bdd: bddContent,
        framework: framework
      });

      setResults(response.data);
    } catch (err: any) {
      setError(
        err.response?.data?.error ||
        err.message ||
        'An error occurred during test execution'
      );
      console.error('Execution error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const passedSteps = results ? collectPlaywrightCode(results) : [];
  const hasPassedTests = results && results.summary.passed > 0;

  const handleClear = () => {
    setBddContent('');
    setResults(null);
    setError(null);
  };

  return (
    <div className="app">
      <StatusBar status={backendStatus} backendUrl={BACKEND_URL} />

      <div className="app-container">
        <header className="app-header">
          <h1>🎭 BDD Test Executor with Playwright</h1>
          <p>Execute BDD scenarios, generate Playwright code, and write to your framework</p>
        </header>

        {/* Framework Setup Section */}
        {!framework && (
          <div className="section">
            <button
              className="toggle-section-btn"
              onClick={() => setShowFrameworkSetup(!showFrameworkSetup)}
            >
              {showFrameworkSetup ? '▼' : '▶'} 🔧 Setup Your Framework (Optional)
            </button>
            
            {showFrameworkSetup && (
              <FrameworkSetup
                BACKEND_URL={BACKEND_URL}
                onFrameworkLoad={(fw) => {
                  setFramework(fw);
                  setShowFrameworkSetup(false);
                }}
              />
            )}
          </div>
        )}

        {framework && (
          <div className="framework-loaded">
            <div className="framework-badge">
              ✅ Framework Loaded: <strong>{framework.type}</strong> ({framework.testFramework})
            </div>
            <button
              className="change-framework-btn"
              onClick={() => {
                setFramework(null);
                setShowFrameworkSetup(true);
              }}
            >
              Change Framework
            </button>
          </div>
        )}

        {/* BDD Input Section */}
        <div className="section">
          <BDDInput
            value={bddContent}
            onChange={setBddContent}
            onExecute={handleExecute}
            onClear={handleClear}
            isLoading={isLoading}
            isBackendConnected={backendStatus === 'connected'}
          />
        </div>

        {/* Error Display */}
        {error && (
          <div className="error-container">
            <p>{error}</p>
          </div>
        )}

        {/* Test Results Section */}
        {results && (
          <div className="section">
            <TestResults results={results} />
          </div>
        )}

        {/* Test File Generator Section */}
        {framework && hasPassedTests && passedSteps.length > 0 && (
          <div className="section">
            <TestFileGenerator
              framework={framework}
              scenarioName={results?.feature || 'Generated Test'}
              bddSteps={passedSteps.map(s => s.step)}
              workingCode={passedSteps.map(s => ({ step: s.step, code: s.code }))}
              BACKEND_URL={BACKEND_URL}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
