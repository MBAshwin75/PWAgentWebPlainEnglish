import React, { useState } from 'react';
import axios from 'axios';
import './FrameworkSetup.css';

interface PageObjectMethod {
  name: string;
  signature: string;
  description: string;
}

interface PageObject {
  className: string;
  filePath: string;
  methods: PageObjectMethod[];
  inheritsFrom: string;
}

interface FrameworkSetupProps {
  onFrameworkLoad: (framework: any) => void;
  BACKEND_URL: string;
}

interface FrameworkStructure {
  featureFileLocation: string;
  pageObjectLocation: string;
  baseClassName: string;
  baseClassPath: string;
  existingPages: PageObject[];
  testStructure: string;
  recommendations: string;
}

const FrameworkSetup: React.FC<FrameworkSetupProps> = ({ onFrameworkLoad, BACKEND_URL }) => {
  const [repoUrl, setRepoUrl] = useState('');
  const [sshKey, setSshKey] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingBranches, setIsLoadingBranches] = useState(false);
  const [frameworkStructure, setFrameworkStructure] = useState<FrameworkStructure | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [localPath, setLocalPath] = useState('');
  const [branches, setBranches] = useState<string[]>([]);
  const [selectedBranch, setSelectedBranch] = useState('main');
  const [showBranches, setShowBranches] = useState(false);

  // List branches when repo URL is entered
  const handleListBranches = async () => {
    if (!repoUrl.trim()) {
      setError('Repository URL is required');
      return;
    }

    setIsLoadingBranches(true);
    setError(null);

    try {
      const response = await axios.post(`${BACKEND_URL}/api/branches`, {
        repoUrl: repoUrl.trim()
      });

      setBranches(response.data.branches);
      setSelectedBranch(response.data.defaultBranch || 'main');
      setShowBranches(true);
      setSuccess(`Found ${response.data.branches.length} branches`);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to list branches');
      console.error('List branches error:', err);
    } finally {
      setIsLoadingBranches(false);
    }
  };

  const handleSetupFramework = async () => {
    if (!repoUrl.trim()) {
      setError('Repository URL is required');
      return;
    }

    setIsLoading(true);
    setError(null);
    setSuccess(null);

    try {
      console.log(`🔄 Cloning branch: ${selectedBranch}`);
      const response = await axios.post(`${BACKEND_URL}/api/framework-setup`, {
        repoUrl: repoUrl.trim(),
        branch: selectedBranch,
        sshKey: sshKey.trim() || undefined
      });

      setFrameworkStructure(response.data.frameworkStructure);
      setLocalPath(response.data.localPath);
      setSuccess(response.data.message);

      onFrameworkLoad({
        ...response.data.frameworkStructure,
        localPath: response.data.localPath,
        repoUrl: repoUrl.trim(),
        branch: response.data.branch,
        sshKey: response.data.sshKey  // ✅ Include SSH key for auto-commits
      });
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to setup framework');
      console.error('Framework setup error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="framework-setup">
      <div className="setup-card">
        <h2>🔧 Framework Setup with LLM Analysis</h2>
        
        <div className="setup-section">
          <label htmlFor="repo-url">
            📦 Repository URL
            <span className="required">*</span>
          </label>
          <input
            id="repo-url"
            type="text"
            placeholder="https://github.com/user/playwright-repo.git"
            value={repoUrl}
            onChange={(e) => setRepoUrl(e.target.value)}
            disabled={isLoading || isLoadingBranches}
            className="input-field"
          />
          <small>Clone your Playwright framework repository</small>
        </div>

        {/* Branch Selection */}
        {!showBranches && (
          <button
            onClick={handleListBranches}
            disabled={isLoadingBranches || !repoUrl.trim()}
            className="list-branches-btn"
          >
            {isLoadingBranches ? '⏳ Fetching branches...' : '📋 List Branches'}
          </button>
        )}

        {showBranches && branches.length > 0 && (
          <div className="setup-section">
            <label htmlFor="branch-select">
              🌿 Select Branch
            </label>
            <select
              id="branch-select"
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              disabled={isLoading}
              className="input-field"
            >
              {branches.map((branch) => (
                <option key={branch} value={branch}>
                  {branch}
                </option>
              ))}
            </select>
            <small>Select the branch to clone and analyze</small>
          </div>
        )}

        <div className="setup-section">
          <label htmlFor="ssh-key">
            🔐 SSH Key (for private repos)
            <span className="optional">OPTIONAL</span>
          </label>
          <textarea
            id="ssh-key"
            placeholder="-----BEGIN OPENSSH PRIVATE KEY-----
MIIEvQIBADANBgkq...
-----END OPENSSH PRIVATE KEY-----"
            value={sshKey}
            onChange={(e) => setSshKey(e.target.value)}
            disabled={isLoading}
            className="input-field textarea"
          />
          <small>Paste your SSH private key for private repositories</small>
        </div>

        <button
          onClick={handleSetupFramework}
          disabled={isLoading || !repoUrl.trim() || !showBranches}
          className="setup-btn"
        >
          {isLoading ? '🤖 Analyzing Framework...' : '✓ Analyze & Clone'}
        </button>

        {error && <div className="error-message">❌ {error}</div>}
        {success && <div className="success-message">✅ {success}</div>}

        {/* Framework Structure Display */}
        {frameworkStructure && (
          <div className="framework-detected">
            <div className="detection-header">🤖 LLM Framework Analysis Results</div>
            
            <div className="framework-info">
              <div className="info-row">
                <span className="label">Base Class:</span>
                <span className="value">{frameworkStructure.baseClassName}</span>
              </div>
              
              <div className="info-row">
                <span className="label">Base Class Path:</span>
                <span className="value">{frameworkStructure.baseClassPath}</span>
              </div>

              <div className="info-row">
                <span className="label">Feature File Location:</span>
                <span className="value">{frameworkStructure.featureFileLocation}</span>
              </div>

              <div className="info-row">
                <span className="label">Page Object Location:</span>
                <span className="value">{frameworkStructure.pageObjectLocation}</span>
              </div>

              {/* Existing Page Objects */}
              {frameworkStructure.existingPages && frameworkStructure.existingPages.length > 0 && (
                <div className="page-objects-section">
                  <div className="section-header">
                    📄 Discovered Page Objects ({frameworkStructure.existingPages.length})
                  </div>
                  <div className="page-objects-list">
                    {frameworkStructure.existingPages.map((page, idx) => (
                      <div key={idx} className="page-object-card">
                        <div className="page-obj-header">
                          <strong>{page.className}</strong>
                          <span className="inherits">extends {page.inheritsFrom}</span>
                          <span className="method-count">{page.methods.length} methods</span>
                        </div>
                        <div className="page-obj-methods">
                          {page.methods.slice(0, 8).map((method, midx) => (
                            <div key={midx} className="method-item">
                              <code title={method.signature}>{method.name}()</code>
                            </div>
                          ))}
                          {page.methods.length > 8 && (
                            <div className="method-item muted">
                              +{page.methods.length - 8} more
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recommendations */}
              {frameworkStructure.recommendations && (
                <div className="recommendations">
                  <div className="section-header">💡 Recommendations</div>
                  <p>{frameworkStructure.recommendations}</p>
                </div>
              )}
            </div>

            <div className="local-path">
              <strong>📁 Local Path:</strong> {localPath}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default FrameworkSetup;
