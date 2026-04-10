#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const args = process.argv.slice(2);
const projectName = args[0];

if (!projectName) {
  console.error('Error: Please specify the project directory.');
  console.log('Usage: npx create-castkit-app <project-directory>');
  process.exit(1);
}

const currentPath = process.cwd();
const projectPath = path.join(currentPath, projectName);
const templatePath = path.join(__dirname, '..', 'template');

if (fs.existsSync(projectPath)) {
  console.error(`Error: Directory ${projectName} already exists.`);
  process.exit(1);
}

console.log(`🚀 Creating CastKit app in ${projectPath}...`);

// Simple recursive copy function
function copyRecursiveSync(src, dest) {
  const exists = fs.existsSync(src);
  const stats = exists && fs.statSync(src);
  const isDirectory = exists && stats.isDirectory();
  if (isDirectory) {
    if (!fs.existsSync(dest)) {
      fs.mkdirSync(dest);
    }
    fs.readdirSync(src).forEach(childItemName => {
      // Ignore node_modules and .next directories to prevent copying them to the new project
      if (childItemName === 'node_modules' || childItemName === '.next') return;
      copyRecursiveSync(path.join(src, childItemName), path.join(dest, childItemName));
    });
  } else {
    fs.copyFileSync(src, dest);
  }
}

// Copy template
fs.mkdirSync(projectPath);
copyRecursiveSync(templatePath, projectPath);

// Rename _gitignore to .gitignore if present
const gitignoreSrc = path.join(projectPath, '_gitignore');
const gitignoreDest = path.join(projectPath, '.gitignore');
if (fs.existsSync(gitignoreSrc)) {
  fs.renameSync(gitignoreSrc, gitignoreDest);
}

console.log(`📦 Installing dependencies using npm...`);
try {
  execSync('npm install', { cwd: projectPath, stdio: 'inherit' });
  console.log(`✅ Dependencies installed successfully!`);
} catch (e) {
  console.error(`⚠️  Failed to install dependencies automatically.`);
  console.log(`Please run 'cd ${projectName} && npm install' manually.`);
}

console.log(`
🎉 Success! Created ${projectName} at ${projectPath}
Inside that directory, you can run several commands:

  npm run dev
    Starts the development server.

  npm run build
    Builds the app for production.

To see your example app in action, run:
  cd ${projectName}
  npm run dev
`);
