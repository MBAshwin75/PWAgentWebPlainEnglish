import React, { useState } from 'react';
import axios from 'axios';
import './TestFileGenerator.css';

interface GeneratedFile {
  path: string;
  fileName: string;
  type: 'feature' | 'test';
  relativePath: string;
  content: string;
}

interface Framework {
  featureFileLocation?: string;
  pageObjectLocation?: string;
  baseClassName?: string;
  existingPages?: any[];
  localPath: string;
  repoUrl: string;
  branch?: string;
  [key: string]: any;
}

interface TestFileGeneratorProps {
  framework: Framework;
  scenarioName: string;
  bddSteps: string[];
  workingCode?: Array<{ step: string; code: string }>;
  BACKEND_URL: string;
}

const TestFileGenerator: React.FC<TestFileGeneratorProps> = ({
  framework,
  scenarioName,
  bddSteps,
  workingCode = [],
  BACKEND_URL
}) => {
  const [generatedFiles, setGeneratedFiles] = useState<GeneratedFile[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [autoCommit, setAutoCommit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [expandedFileIndex, setExpandedFileIndex] = useState<number | null>(null);

  const handleGenerateTests = async () => {
    if (!bddSteps || bddSteps.length === 0) {
      setError('No BDD steps to generate tests from');
      return;
    }

    setIsGenerating(true);
    setError(null);
    setSuccess(null);

    try {
      console.log(`🧠 Sending to LLM-powered test generator...`);
      const response = await axios.post(`${BACKEND_URL}/api/write-tests`, {
        localPath: framework.localPath,
        frameworkStructure: framework,
        scenarioName,
        bddSteps,
        autoCommit
      });

      setGeneratedFiles(response.data.files || []);
      
      // Expand both files if available
      if (response.data.files && response.data.files.length > 0) {
        setExpandedFileIndex(0);
      }

      setSuccess(response.data.message || `✅ ${response.data.files.length} test file(s) generated successfully!`);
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
        <h3>📄 LLM-Powered Test File Generator</h3>
        
        {/* PROMINENT: Display Actual Working Code FIRST */}
        {workingCode && workingCode.length > 0 ? (
          <div className="working-code-section-prominent">
            <div className="working-code-header">
              ⚡ ACTUAL WORKING PLAYWRIGHT CODE THAT EXECUTED TESTS ⚡
            </div>
            <div className="working-code-list">
              {workingCode.map((item, idx) => (
                <div key={idx} className="working-code-item">
                  <div className="working-code-step">Step {idx + 1}: {item.step}</div>
                  <pre className="actual-code-block"><code>{item.code}</code></pre>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="no-working-code-message">
            ℹ️ No working code captured yet. Run tests first to see actual executed code.
          </div>
        )}

        <div className="framework-info-summary">
          <span className="badge" title="Base Class">{framework.baseClassName || 'Framework'}</span>
          <span className="badge" title="Feature Location">{framework.featureFileLocation || 'tests'}</span>
          <span className="path-info">{scenarioName}</span>
        </div>

        <div className="steps-preview">
          <div className="steps-header">BDD Steps ({bddSteps.length}):</div>
          {bddSteps.slice(0, 3).map((step, idx) => (
            <div key={idx} className="step-item">{step}</div>
          ))}
          {bddSteps.length > 3 && (
            <div className="step-item muted">+{bddSteps.length - 3} more steps...</div>
          )}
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
          disabled={isGenerating || !bddSteps.length}
          className="generate-btn"
        >
          {isGenerating ? '🤖 Analyzing steps & Generating...' : '🚀 Generate & Write Tests'}
        </button>

        {error && <div className="error-box">❌ {error}</div>}
        {success && <div className="success-box">{success}</div>}

        {/* Generated Files Display */}
        {generatedFiles.length > 0 && (
          <div className="generated-files">
            <div className="files-header">
              <h4>📝 Generated Files Summary</h4>
              <span className="file-count">
                {generatedFiles.filter(f => f.type === 'feature').length} Feature + {generatedFiles.filter(f => f.type === 'test').length} TypeScript
              </span>
            </div>

            <div className="files-list">
              {/* Feature Files */}
              {generatedFiles.filter(f => f.type === 'feature').map((file, index) => (
                <div key={`${file.type}-${index}`} className="file-item">
                  <div
                    className="file-header-clickable"
                    onClick={() => setExpandedFileIndex(expandedFileIndex === index ? null : index)}
                  >
                    <span className="file-icon">📝</span>
                    <span className="file-name">{file.fileName}</span>
                    <span className="file-type-badge feature">FEATURE</span>
                    <span className="file-path">{file.relativePath}</span>
                    <span className="expand-icon">{expandedFileIndex === index ? '▼' : '▶'}</span>
                  </div>

                  {expandedFileIndex === index && (
                    <div className="file-content">
                      <pre className="code-display">
                        <code>{file.content}</code>
                      </pre>
                      <div className="file-meta">
                        <span className="meta-item">📊 Lines: {file.content.split('\n').length}</span>
                        <span className="meta-item">📦 Type: Gherkin Feature</span>
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {/* TypeScript Test Files */}
              {generatedFiles.filter(f => f.type === 'test').map((file, index) => (
                <div key={`${file.type}-${index}`} className="file-item">
                  <div
                    className="file-header-clickable"
                    onClick={() => setExpandedFileIndex(expandedFileIndex === index + 100 ? null : index + 100)}
                  >
                    <span className="file-icon">🧪</span>
                    <span className="file-name">{file.fileName}</span>
                    <span className="file-type-badge test">TEST</span>
                    <span className="file-path">{file.relativePath}</span>
                    <span className="expand-icon">{expandedFileIndex === index + 100 ? '▼' : '▶'}</span>
                  </div>

                  {expandedFileIndex === index + 100 && (
                    <div className="file-content">
                      <div className="code-note">
                        🤖 LLM-generated TypeScript test with automatic method reuse from page objects
                      </div>
                      <pre className="code-display">
                        <code>{file.content}</code>
                      </pre>
                      <div className="file-meta">
                        <span className="meta-item">📊 Lines: {file.content.split('\n').length}</span>
                        <span className="meta-item">📦 Type: TypeScript/Playwright</span>
                        <span className="meta-item" title="Uses existing page object methods">
                          🧬 Method Reuse: Smart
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
