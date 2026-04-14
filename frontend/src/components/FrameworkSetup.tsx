import React, { useState } from 'react';
import axios from 'axios';
import './FrameworkSetup.css';

interface PageObjectMethod {
  name: string;
  params: string[];
}

interface PageObject {
  name: string;
  filePath: string;
  methods: PageObjectMethod[];
  extendsBasePage: boolean;
}

interface FrameworkSetupProps {
  onFrameworkLoad: (framework: any) => void;
  BACKEND_URL: string;
}

interface FrameworkInfo {
  type: string;
  testDir: string;
  testFramework: string;
  features: string[];
  pages: string[];
  pageObjects?: PageObject[];
  structure: any;
}

const FrameworkSetup: React.FC<FrameworkSetupProps> = ({ onFrameworkLoad, BACKEND_URL }) => {
  const [repoUrl, setRepoUrl] = useState('');
  const [sshKey, setSshKey] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [framework, setFramework] = useState<FrameworkInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [localPath, setLocalPath] = useState('');

  const handleSetupFramework = async () => {
    if (!repoUrl.trim()) {
      setError('Repository URL is required');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await axios.post(`${BACKEND_URL}/api/framework-setup`, {
        repoUrl: repoUrl.trim(),
        sshKey: sshKey.trim() || undefined
      });

      setFramework(response.data.framework);
      setLocalPath(response.data.localPath);
      onFrameworkLoad({
        ...response.data.framework,
        localPath: response.data.localPath,
        repoUrl: repoUrl.trim()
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
        <h2>🔧 Framework Setup</h2>
        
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
            disabled={isLoading}
            className="input-field"
          />
          <small>Clone your Playwright framework repository</small>
        </div>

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
          disabled={isLoading || !repoUrl.trim()}
          className="setup-btn"
        >
          {isLoading ? '⏳ Analyzing...' : '✓ Analyze Framework'}
        </button>

        {error && <div className="error-message">{error}</div>}

        {framework && (
          <div className="framework-detected">
            <div className="detection-header">✅ Framework Detected</div>
            
            <div className="framework-info">
              <div className="info-row">
                <span className="label">Framework Type:</span>
                <span className="value">{framework.type}</span>
              </div>
              
              <div className="info-row">
                <span className="label">Test Framework:</span>
                <span className="value">{framework.testFramework}</span>
              </div>
              
              <div className="info-row">
                <span className="label">Test Directory:</span>
                <span className="value">{framework.testDir}</span>
              </div>

              {framework.structure.bdd && (
                <div className="info-row">
                  <span className="label">📝 BDD Features:</span>
                  <span className="value">{framework.features.length} files</span>
                </div>
              )}

              {framework.structure.pom && (
                <div className="info-row">
                  <span className="label">🏗️ POM Pages:</span>
                  <span className="value">{framework.pages.length} files</span>
                </div>
              )}

              {framework.structure.conventions.length > 0 && (
                <div className="conventions">
                  <span className="label">📋 Conventions Detected:</span>
                  <ul>
                    {framework.structure.conventions.map((conv: string, i: number) => (
                      <li key={i}>{conv}</li>
                    ))}
                  </ul>
                </div>
              )}

              {framework.pageObjects && framework.pageObjects.length > 0 && (
                <div className="page-objects-section">
                  <span className="label">📄 Page Objects Discovered:</span>
                  <div className="page-objects-list">
                    {framework.pageObjects.map((pageObj, idx) => (
                      <div key={idx} className="page-object-card">
                        <div className="page-obj-header">
                          <strong>{pageObj.name}</strong>
                          <span className="method-count">{pageObj.methods.length} methods</span>
                        </div>
                        <div className="page-obj-methods">
                          {pageObj.methods.slice(0, 5).map((method, midx) => (
                            <div key={midx} className="method-item">
                              <code>{method.name}()</code>
                            </div>
                          ))}
                          {pageObj.methods.length > 5 && (
                            <div className="method-item muted">
                              +{pageObj.methods.length - 5} more methods
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="local-path">
              <strong>Local Path:</strong> {localPath}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default FrameworkSetup;
