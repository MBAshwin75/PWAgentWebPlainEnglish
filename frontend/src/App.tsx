import React, { useState } from 'react';
import axios from 'axios';
import './App.css';
import BDDInput from './components/BDDInput';
import TestResults from './components/TestResults';
import StatusBar from './components/StatusBar';

export interface ExecutionResult {
  feature: string;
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

  const handleExecute = async () => {
    if (!bddContent.trim()) {
      setError('Please enter BDD content');
      return;
    }

    if (backendStatus !== 'connected') {
      setError('Backend is not connected. Make sure the backend server is running on port 3001');
      return;
    }

    setIsLoading(true);
    setError(null);
    setResults(null);

    try {
      const response = await axios.post<ExecutionResult>(
        `${BACKEND_URL}/api/execute`,
        { bdd: bddContent },
        { timeout: 120000 } // 2 minute timeout for long-running tests
      );
      setResults(response.data);
    } catch (err: any) {
      const errorMessage = err.response?.data?.error || err.message || 'Failed to execute tests';
      setError(errorMessage);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClear = () => {
    setBddContent('');
    setResults(null);
    setError(null);
  };

  return (
    <div className="app">
      <StatusBar status={backendStatus} backendUrl={BACKEND_URL} />
      <div className="container">
        <header className="header">
          <h1>BDD Test Executor</h1>
          <p>Write BDD scenarios and execute them with Playwright</p>
        </header>

        <div className="main-content">
          <BDDInput
            value={bddContent}
            onChange={setBddContent}
            onExecute={handleExecute}
            onClear={handleClear}
            isLoading={isLoading}
            isBackendConnected={backendStatus === 'connected'}
          />

          {error && <div className="error-banner">{error}</div>}

          {results && (
            <TestResults results={results} />
          )}

          {isLoading && (
            <div className="loading">
              <div className="spinner"></div>
              <p>Executing tests with Playwright...</p>
              <p className="subtitle">(Browser will open in headful mode)</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default App;
