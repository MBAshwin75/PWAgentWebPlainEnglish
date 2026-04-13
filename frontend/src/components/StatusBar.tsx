import React from 'react';
import './StatusBar.css';

interface StatusBarProps {
  status: 'connected' | 'disconnected';
  backendUrl: string;
}

const StatusBar: React.FC<StatusBarProps> = ({ status, backendUrl }) => {
  return (
    <div className="status-bar">
      <div className="status-content">
        <div className="status-info">
          <span className={`status-indicator ${status}`}></span>
          <span className="status-text">
            Backend: <strong>{status === 'connected' ? 'Connected' : 'Disconnected'}</strong>
          </span>
        </div>
        <div className="backend-url">{backendUrl}</div>
      </div>
    </div>
  );
};

export default StatusBar;
