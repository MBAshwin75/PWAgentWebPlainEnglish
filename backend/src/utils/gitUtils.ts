import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

/**
 * Clone a git repository (public or private with SSH key)
 */
export async function cloneRepository(
  repoUrl: string,
  sshKey?: string
): Promise<{ localPath: string; cloned: boolean }> {
  // Use local temp-repos folder in project root instead of system temp
  const projectRoot = path.resolve(__dirname, '../../..');
  const tmpDir = path.join(projectRoot, 'temp-repos');
  
  if (!fs.existsSync(tmpDir)) {
    fs.mkdirSync(tmpDir, { recursive: true });
  }

  // Generate unique folder name from repo URL
  const repoName = repoUrl.split('/').pop()?.replace('.git', '') || 'repo';
  const timestamp = Date.now();
  const localPath = path.join(tmpDir, `${repoName}-${timestamp}`);

  console.log(`🔄 Cloning repository: ${repoUrl}`);

  try {
    // If SSH key is provided, set up SSH agent
    if (sshKey) {
      const sshKeyPath = path.join(os.homedir(), '.ssh', `pw-agent-key-${timestamp}`);
      
      // Write SSH key to temp file
      fs.writeFileSync(sshKeyPath, sshKey, { mode: 0o600 });
      console.log(`🔐 Using SSH key from: ${sshKeyPath}`);

      // Clone using SSH with custom key
      try {
        execSync(
          `GIT_SSH_COMMAND="ssh -i ${sshKeyPath} -o StrictHostKeyChecking=accept-new" git clone ${repoUrl} "${localPath}"`,
          { stdio: 'inherit' }
        );
      } finally {
        // Clean up SSH key after clone
        try {
          fs.unlinkSync(sshKeyPath);
        } catch (e) {
          console.log('⚠️  Could not clean up SSH key');
        }
      }
    } else {
      // Clone without SSH (public repo or token-based)
      execSync(`git clone ${repoUrl} "${localPath}"`, { stdio: 'inherit' });
    }

    console.log(`✅ Repository cloned to: ${localPath}`);
    return { localPath, cloned: true };
  } catch (error) {
    console.error(`❌ Clone failed:`, error);
    
    // Clean up failed clone
    if (fs.existsSync(localPath)) {
      try {
        fs.rmSync(localPath, { recursive: true, force: true });
      } catch (e) {
        console.log('⚠️  Could not clean up failed clone');
      }
    }

    throw error;
  }
}

/**
 * Get current branch and ensure working tree is clean
 */
export async function getRepositoryInfo(repoPath: string): Promise<{
  branch: string;
  isDirty: boolean;
  remote: string;
}> {
  try {
    const branch = execSync(`cd "${repoPath}" && git rev-parse --abbrev-ref HEAD`, {
      encoding: 'utf-8'
    }).trim();

    const status = execSync(`cd "${repoPath}" && git status --porcelain`, {
      encoding: 'utf-8'
    }).trim();

    const remote = execSync(`cd "${repoPath}" && git config --get remote.origin.url`, {
      encoding: 'utf-8'
    }).trim();

    return {
      branch,
      isDirty: status.length > 0,
      remote
    };
  } catch (error) {
    throw new Error(`Failed to get repository info: ${error}`);
  }
}

/**
 * Commit and push changes to repository
 */
export async function commitAndPush(
  repoPath: string,
  message: string,
  sshKey?: string
): Promise<{ success: boolean; message: string }> {
  try {
    // Stage all changes
    execSync(`cd "${repoPath}" && git add -A`, { stdio: 'inherit' });

    // Commit
    execSync(`cd "${repoPath}" && git commit -m "${message}"`, { stdio: 'inherit' });

    // Push (with SSH key if provided)
    if (sshKey) {
      const timestamp = Date.now();
      const sshKeyPath = path.join(os.homedir(), '.ssh', `pw-agent-key-${timestamp}`);
      fs.writeFileSync(sshKeyPath, sshKey, { mode: 0o600 });

      try {
        execSync(
          `cd "${repoPath}" && GIT_SSH_COMMAND="ssh -i ${sshKeyPath} -o StrictHostKeyChecking=accept-new" git push`,
          { stdio: 'inherit' }
        );
      } finally {
        try {
          fs.unlinkSync(sshKeyPath);
        } catch (e) {}
      }
    } else {
      execSync(`cd "${repoPath}" && git push`, { stdio: 'inherit' });
    }

    return { success: true, message: 'Changes committed and pushed successfully' };
  } catch (error) {
    console.error(`❌ Commit/Push failed:`, error);
    throw error;
  }
}

/**
 * Show git diff for a file
 */
export function getDiff(repoPath: string, filePath: string): string {
  try {
    const relativePath = path.relative(repoPath, filePath);
    const diff = execSync(`cd "${repoPath}" && git diff --no-index /dev/null "${filePath}" || true`, {
      encoding: 'utf-8'
    }).trim();
    return diff;
  } catch (error) {
    return `Failed to get diff: ${error}`;
  }
}

/**
 * List all available branches in a remote repository
 */
export async function listRemoteBranches(repoUrl: string): Promise<string[]> {
  try {
    const output = execSync(`git ls-remote --heads ${repoUrl}`, {
      encoding: 'utf-8'
    });

    const branches = output
      .split('\n')
      .filter((line) => line.trim())
      .map((line) => {
        const parts = line.split('refs/heads/');
        return parts[1] || '';
      })
      .filter((branch) => branch.length > 0);

    console.log(`📋 Found ${branches.length} branches:`, branches);
    return branches;
  } catch (error) {
    console.error(`❌ Failed to list branches:`, error);
    throw error;
  }
}

/**
 * Clone a specific branch from repository
 */
export async function cloneRepositoryBranch(
  repoUrl: string,
  branch: string = 'main',
  sshKey?: string
): Promise<{ localPath: string; cloned: boolean; branch: string }> {
  const projectRoot = path.resolve(__dirname, '../../..');
  const tmpDir = path.join(projectRoot, 'temp-repos');

  if (!fs.existsSync(tmpDir)) {
    fs.mkdirSync(tmpDir, { recursive: true });
  }

  const repoName = repoUrl.split('/').pop()?.replace('.git', '') || 'repo';
  const timestamp = Date.now();
  const localPath = path.join(tmpDir, `${repoName}-${timestamp}`);

  console.log(`🔄 Cloning repository: ${repoUrl} (branch: ${branch})`);

  try {
    if (sshKey) {
      const sshKeyPath = path.join(os.homedir(), '.ssh', `pw-agent-key-${timestamp}`);
      fs.writeFileSync(sshKeyPath, sshKey, { mode: 0o600 });

      try {
        execSync(
          `GIT_SSH_COMMAND="ssh -i ${sshKeyPath} -o StrictHostKeyChecking=accept-new" git clone --branch ${branch} ${repoUrl} "${localPath}"`,
          { stdio: 'inherit' }
        );
      } finally {
        try {
          fs.unlinkSync(sshKeyPath);
        } catch (e) {
          console.log('⚠️  Could not clean up SSH key');
        }
      }
    } else {
      execSync(`git clone --branch ${branch} ${repoUrl} "${localPath}"`, { stdio: 'inherit' });
    }

    console.log(`✅ Repository cloned to: ${localPath} on branch: ${branch}`);
    return { localPath, cloned: true, branch };
  } catch (error) {
    console.error(`❌ Clone failed:`, error);

    if (fs.existsSync(localPath)) {
      try {
        fs.rmSync(localPath, { recursive: true, force: true });
      } catch (e) {
        console.log('⚠️  Could not clean up failed clone');
      }
    }

    throw error;
  }
}

/**
 * Clean up temporary repositories
 */
export function cleanupTempRepo(repoPath: string): void {
  try {
    fs.rmSync(repoPath, { recursive: true, force: true });
    console.log(`✅ Cleaned up: ${repoPath}`);
  } catch (error) {
    console.log(`⚠️  Could not clean up ${repoPath}: ${error}`);
  }
}
