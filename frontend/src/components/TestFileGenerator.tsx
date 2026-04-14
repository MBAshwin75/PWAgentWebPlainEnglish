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

interface GeneratedFile {
  testFilePath: string;
  relativePath: string;
  format: string;
  description: string;
  newContent: string;
  existingContent: string;
}

interface TestFileGeneratorProps {
  framework: Framework;
  scenarioName: string;
  playwrightSteps: TestStep[];
  BACKEND_URL: string;
}

const TestFileGenerator: React.FC<TestFileGeneratorProps> = ({
  framework,
  scenarioName,
  playwrightSteps,
  BACKEND_URL
}) => {
  const [generatedFiles, setGeneratedFiles] = useState<GeneratedFile[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [autoCommit, setAutoCommit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [expandedFileIndex, setExpandedFileIndex] = useState<number | null>(0);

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

      setGeneratedFiles(response.data.files || []);
      setExpandedFileIndex(0);

      if (response.data.commitResult?.success) {
        setSuccess('✅ Test files generated, committed and pushed to repository!');
      } else {
        setSuccess(`✅ ${response.data.files.length} test file(s) generated successfully!`);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to generate test files');
      console.error('Test generation error:', err);
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="test-file-generator">
      <div className="generator-card">
        <h3>📄 Generate Test Files</h3>
        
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

        {generatedFiles.length > 0 && (
          <div className="generated-files">
            <div className="files-header">
              <h4>📝 Generated Files ({generatedFiles.length})</h4>
            </div>

            <div className="files-list">
              {generatedFiles.map((file, index) => (
                <div key={index} className="file-item">
                  <div
                    className="file-header-clickable"
                    onClick={() => setExpandedFileIndex(expandedFileIndex === index ? null : index)}
                    style={{ cursor: 'pointer', padding: '12px', backgroundColor: '#f5f5f5', borderRadius: '4px', marginBottom: '8px' }}
                  >
                    <span style={{ fontSize: '14px', fontWeight: 'bold' }}>
                      {expandedFileIndex === index ? '▼' : '▶'} {file.description}
                    </span>
                    <span style={{ fontSize: '12px', color: '#666', marginLeft: '12px' }}>
                      {file.relativePath}
                    </span>
                  </div>

                  {expandedFileIndex === index && (
                    <div className="file-diff">
                      <div className="diff-container">
                        <div className="diff-section">
                          <div className="diff-title">
                            {file.existingContent ? '🔴 Original' : '➕ New File'}
                          </div>
                          <pre className="code-diff">
                            <code>{file.existingContent || '(File does not exist - will be created)'}</code>
                          </pre>
                        </div>

                        <div className="diff-arrow">→</div>

                        <div className="diff-section">
                          <div className="diff-title">🟢 Generated</div>
                          <pre className="code-diff">
                            <code>{file.newContent}</code>
                          </pre>
                        </div>
                      </div>

                      <div className="diff-stats">
                        <span className="stat">
                          📊 Lines: {file.newContent.split('\n').length}
                        </span>
                        <span className="stat">
                          📦 Format: {file.format}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default TestFileGenerator;
