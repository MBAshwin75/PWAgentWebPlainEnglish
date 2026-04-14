import React, { useState } from 'react';
import axios from 'axios';
import './TestFileGenerator.css';

interface TestStep {
  step: string;
  code: string;
}

interface Framework {
  type: string;
  testDir: string;
  testFramework: string;
  localPath: string;
  repoUrl: string;
  [key: string]: any;
}

interface TestFileGeneratorProps {
  framework: Framework;
  scenarioName: string;
  playwrightSteps: TestStep[];
  BACKEND_URL: string;
}

interface DiffView {
  existing: string;
  new: string;
  filePath: string;
}

const TestFileGenerator: React.FC<TestFileGeneratorProps> = ({
  framework,
  scenarioName,
  playwrightSteps,
  BACKEND_URL
}) => {
  const [diffView, setDiffView] = useState<DiffView | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [autoCommit, setAutoCommit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleGenerateTests = async () => {
    setIsGenerating(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await axios.post(`${BACKEND_URL}/api/write-tests`, {
        localPath: framework.localPath,
        framework,
        scenarioName,
        playwrightSteps,
        autoCommit
      });

      setDiffView({
        existing: response.data.existingContent,
        new: response.data.newContent,
        filePath: response.data.testFilePath
      });

      if (response.data.commitResult?.success) {
        setSuccess('✅ Test file generated, committed and pushed to repository!');
      } else {
        setSuccess('✅ Test file generated successfully!');
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to generate test file');
      console.error('Test generation error:', err);
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="test-file-generator">
      <div className="generator-card">
        <h3>📄 Generate Test File</h3>
        
        <div className="framework-info-summary">
          <span className="badge">{framework.type}</span>
          <span className="badge">{framework.testFramework}</span>
          <span className="path-info">{scenarioName}</span>
        </div>

        <div className="generate-options">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={autoCommit}
              onChange={(e) => setAutoCommit(e.target.checked)}
              disabled={isGenerating}
            />
            <span>Auto-commit and push to repository</span>
          </label>
        </div>

        <button
          onClick={handleGenerateTests}
          disabled={isGenerating || !playwrightSteps.length}
          className="generate-btn"
        >
          {isGenerating ? '⏳ Generating...' : '🚀 Generate & Write Tests'}
        </button>

        {error && <div className="error-box">{error}</div>}
        {success && <div className="success-box">{success}</div>}

        {diffView && (
          <div className="diff-view">
            <div className="diff-header">
              <h4>📝 File Changes</h4>
              <span className="file-path">{diffView.filePath}</span>
            </div>

            <div className="diff-container">
              <div className="diff-section">
                <div className="diff-title">
                  {diffView.existing ? '🔴 Original' : '➕ New File'}
                </div>
                <pre className="code-diff">
                  <code>{diffView.existing || '(File does not exist - will be created)'}</code>
                </pre>
              </div>

              <div className="diff-arrow">→</div>

              <div className="diff-section">
                <div className="diff-title">🟢 Generated</div>
                <pre className="code-diff">
                  <code>{diffView.new}</code>
                </pre>
              </div>
            </div>

            <div className="diff-stats">
              <span className="stat">
                📊 Lines: {diffView.new.split('\n').length}
              </span>
              <span className="stat">
                📦 Format: {diffView.existing ? 'Updated' : 'New'}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default TestFileGenerator;
