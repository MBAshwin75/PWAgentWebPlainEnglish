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
  const [customInstructions, setCustomInstructions] = useState('');
  const [editedFiles, setEditedFiles] = useState<{ [key: string]: string }>({});
  const [commitMessage, setCommitMessage] = useState('Edited and refined test files');
  const [isCommitting, setIsCommitting] = useState(false);
  const [frameworkDoc, setFrameworkDoc] = useState<any>(null);
  const [isLoadingFrameworkDoc, setIsLoadingFrameworkDoc] = useState(false);
  const [showFrameworkDoc, setShowFrameworkDoc] = useState(true);

  const handleGenerateFrameworkDocs = async () => {
    setIsLoadingFrameworkDoc(true);
    setError(null);
    
    try {
      console.log(`📚 Generating comprehensive framework documentation...`);
      const response = await axios.post(`${BACKEND_URL}/api/generate-framework-docs`, {
        localPath: framework.localPath
      });
      
      setFrameworkDoc(response.data.frameworkDoc);
      setSuccess('✅ Framework documentation generated successfully!');
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to generate framework documentation');
      console.error('Framework doc error:', err);
    } finally {
      setIsLoadingFrameworkDoc(false);
    }
  };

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
        autoCommit: true,  // ✅ Always auto-commit
        sshKey: framework.sshKey  // ✅ Pass SSH key from framework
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

  const handleIntelligentGenerate = async () => {
    if (!workingCode || workingCode.length === 0) {
      setError('No working code captured. Run tests first!');
      return;
    }

    setIsGenerating(true);
    setError(null);
    setSuccess(null);

    try {
      console.log(`🧠 Generating intelligent tests from working code with framework docs...`);
      
      // Generate framework docs if not already done
      let docToUse = frameworkDoc;
      if (!docToUse) {
        console.log(`📚 Framework doc not loaded, generating...`);
        const docResponse = await axios.post(`${BACKEND_URL}/api/generate-framework-docs`, {
          localPath: framework.localPath
        });
        docToUse = docResponse.data.frameworkDoc;
        setFrameworkDoc(docToUse);
      }

      const response = await axios.post(`${BACKEND_URL}/api/generate-smart-from-working-code-with-docs`, {
        workingCodeSteps: workingCode,
        frameworkStructure: framework,
        scenarioName,
        localPath: framework.localPath,
        frameworkDoc: docToUse,
        autoCommit: true,  // ✅ Auto-commit after generation
        sshKey: framework.sshKey  // ✅ Pass SSH key
      });

      setGeneratedFiles(response.data.files || []);
      
      // Expand both files if available
      if (response.data.files && response.data.files.length > 0) {
        setExpandedFileIndex(0);
      }

      setSuccess(response.data.message || `✅ ${response.data.files.length} test file(s) generated successfully!`);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to generate intelligent tests');
      console.error('Intelligent generation error:', err);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleEditAndCommit = async () => {
    if (!generatedFiles || generatedFiles.length === 0) {
      setError('No generated files to commit');
      return;
    }

    if (!commitMessage.trim()) {
      setError('Please enter a commit message');
      return;
    }

    setIsCommitting(true);
    setError(null);
    setSuccess(null);

    try {
      // Prepare files with edited content
      const filesToCommit = generatedFiles.map(file => ({
        path: file.relativePath,
        content: editedFiles[file.relativePath] || file.content
      }));

      console.log(`📤 Committing ${filesToCommit.length} file(s) with message: "${commitMessage}"`);
      
      const response = await axios.post(`${BACKEND_URL}/api/edit-and-commit`, {
        localPath: framework.localPath,
        files: filesToCommit,
        customInstructions,
        commitMessage,
        autoCommit: true
      });

      setSuccess(`✅ Files committed and pushed successfully!\n${response.data.message}`);
      
      // Clear edited files after successful commit
      setEditedFiles({});
      setCommitMessage('Edited and refined test files');
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to commit and push files');
      console.error('Commit error:', err);
    } finally {
      setIsCommitting(false);
    }
  };

  const handleFileEdit = (filePath: string, newContent: string) => {
    setEditedFiles(prev => ({
      ...prev,
      [filePath]: newContent
    }));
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

        {/* Framework Documentation Section */}
        {showFrameworkDoc && (
          <div className="framework-doc-section">
            <div className="framework-doc-header">
              <h4>📚 Framework Documentation</h4>
              {!frameworkDoc && (
                <button
                  onClick={handleGenerateFrameworkDocs}
                  disabled={isLoadingFrameworkDoc}
                  className="generate-doc-btn"
                  title="Analyzes the entire framework structure and generates comprehensive documentation"
                >
                  {isLoadingFrameworkDoc ? '⏳ Analyzing...' : '🔍 Analyze Framework'}
                </button>
              )}
              {frameworkDoc && (
                <button
                  onClick={() => setShowFrameworkDoc(false)}
                  className="close-doc-btn"
                  title="Hide framework documentation"
                >
                  ✕
                </button>
              )}
            </div>

            {frameworkDoc ? (
              <div className="framework-doc-content">
                {frameworkDoc.baseClass && (
                  <div className="framework-section">
                    <h5>🏗️ Base Class: {frameworkDoc.baseClass.name}</h5>
                    <div className="base-class-info">
                      <div className="base-path">📁 Location: {frameworkDoc.baseClass.path}</div>
                      {frameworkDoc.baseClass.methods && frameworkDoc.baseClass.methods.length > 0 && (
                        <div className="methods-list">
                          <div className="methods-label">Available Methods ({frameworkDoc.baseClass.methods.length}):</div>
                          <ul>
                            {frameworkDoc.baseClass.methods.map((method: any, idx: number) => (
                              <li key={idx} title={method.description}>
                                <code>{method.name}</code> - {method.description || 'Method'}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {frameworkDoc.conventions && frameworkDoc.conventions.length > 0 && (
                  <div className="framework-section">
                    <h5>📋 Framework Conventions:</h5>
                    <ul>
                      {frameworkDoc.conventions.map((conv: string, idx: number) => (
                        <li key={idx}>{conv}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {frameworkDoc.recommendations && frameworkDoc.recommendations.length > 0 && (
                  <div className="framework-section">
                    <h5>💡 Best Practices:</h5>
                    <ul>
                      {frameworkDoc.recommendations.map((rec: string, idx: number) => (
                        <li key={idx}>{rec}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <div className="framework-doc-placeholder">
                Click "Analyze Framework" to generate comprehensive documentation about your test framework's structure, available methods, and best practices.
              </div>
            )}
          </div>
        )}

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

        <div className="button-group">
          <button
            onClick={handleIntelligentGenerate}
            disabled={isGenerating || !workingCode || workingCode.length === 0}
            className="generate-btn intelligent-btn"
            title="Uses actual working code to generate smart page classes and feature files"
          >
            {isGenerating ? '🧠 Generating Smart Tests...' : '🧠 Generate Smart Tests from Working Code'}
          </button>
          
          <button
            onClick={handleGenerateTests}
            disabled={isGenerating || !bddSteps.length}
            className="generate-btn generic-btn"
            title="Generates generic tests from BDD steps only"
          >
            {isGenerating ? '🤖 Analyzing steps & Generating...' : '🚀 Generate Generic Tests'}
          </button>
        </div>

        {error && <div className="error-box">❌ {error}</div>}
        {success && <div className="success-box">{success}</div>}

        {/* Custom Instructions & Commit Section */}
        {generatedFiles.length > 0 && (
          <div className="edit-and-commit-section">
            <h4>✏️ Edit Files & Commit to Repository</h4>
            
            <div className="instructions-area">
              <label>📋 Custom Instructions (for LLM refinements):</label>
              <textarea
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                placeholder="e.g., 'Use more specific selectors', 'Add error handling', 'Improve method names', etc."
                className="instructions-input"
                rows={3}
              />
            </div>

            <div className="commit-area">
              <label>💾 Commit Message:</label>
              <input
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                placeholder="e.g., 'feat: Add page object methods for product page'"
                className="commit-input"
              />
            </div>

            <div className="commit-button-group">
              <button
                onClick={handleEditAndCommit}
                disabled={isCommitting || generatedFiles.length === 0}
                className="commit-btn"
              >
                {isCommitting ? '⏳ Committing...' : '🚀 Commit & Push to Repository'}
              </button>
            </div>

            <div className="edit-hint">
              💡 Edit code above, then commit. Files will be written to disk and pushed to git.
            </div>
          </div>
        )}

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
                      <textarea
                        className="code-editor"
                        value={editedFiles[file.relativePath] !== undefined ? editedFiles[file.relativePath] : file.content}
                        onChange={(e) => handleFileEdit(file.relativePath, e.target.value)}
                        rows={Math.min(20, file.content.split('\n').length + 2)}
                      />
                      <div className="file-meta">
                        <span className="meta-item">📊 Lines: {(editedFiles[file.relativePath] !== undefined ? editedFiles[file.relativePath] : file.content).split('\n').length}</span>
                        <span className="meta-item">📦 Type: Gherkin Feature</span>
                        {editedFiles[file.relativePath] && <span className="meta-item" style={{color: '#ff6b35'}}>✏️ Modified</span>}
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
                      <textarea
                        className="code-editor"
                        value={editedFiles[file.relativePath] !== undefined ? editedFiles[file.relativePath] : file.content}
                        onChange={(e) => handleFileEdit(file.relativePath, e.target.value)}
                        rows={Math.min(25, file.content.split('\n').length + 2)}
                      />
                      <div className="file-meta">
                        <span className="meta-item">📊 Lines: {(editedFiles[file.relativePath] !== undefined ? editedFiles[file.relativePath] : file.content).split('\n').length}</span>
                        <span className="meta-item">📦 Type: TypeScript/Playwright</span>
                        <span className="meta-item" title="Uses existing page object methods">
                          🧬 Method Reuse: Smart
                        </span>
                        {editedFiles[file.relativePath] && <span className="meta-item" style={{color: '#ff6b35'}}>✏️ Modified</span>}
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
