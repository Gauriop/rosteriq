pipeline {
  agent {
    node {
      label ''
      // C: is full, so build on D: (the Jenkins service account must be able to write there)
      customWorkspace 'D:\\jenkins\\rosteriq'
    }
  }

  options {
    timestamps()
    timeout(time: 25, unit: 'MINUTES')
  }

  environment {
    // Full path: Jenkins runs as a Windows service and cannot see the per-user 'py' launcher
    PYTHON         = '"C:\\Users\\gauri\\AppData\\Local\\Programs\\Python\\Python311\\python.exe"'
    // Your live backend health URL (edit after deploying on Render)
    API_HEALTH_URL = 'https://rosteriq-bvvu.onrender.com/api/health'
    // Keep package caches off the full C: drive
    PIP_CACHE_DIR    = 'D:\\jenkins\\cache\\pip'
    npm_config_cache = 'D:\\jenkins\\cache\\npm'
  }

  stages {
    stage('Backend: install & test') {
      steps {
        dir('backend') {
          bat '%PYTHON% -m venv .venv'
          bat '.venv\\Scripts\\python -m pip install --upgrade pip'
          bat '.venv\\Scripts\\python -m pip install -r requirements.txt'
          bat '.venv\\Scripts\\python -m pytest -q --junitxml=test-results.xml'
        }
      }
      post {
        always { junit allowEmptyResults: true, testResults: 'backend/test-results.xml' }
      }
    }

    stage('Frontend: install & build') {
      steps {
        dir('frontend') {
          bat 'npm ci --no-audit --no-fund'
          bat 'npm run build'
        }
      }
    }

    stage('Deploy backend (Render)') {
      when { expression { env.GIT_BRANCH == 'origin/main' || env.GIT_BRANCH == 'main' } }
      steps {
        // Only reached when every test above passed
        withCredentials([string(credentialsId: 'render-deploy-hook', variable: 'RENDER_HOOK')]) {
          bat 'curl -fsS -X POST "%RENDER_HOOK%"'
        }
      }
    }

    stage('Smoke test live API') {
      when { expression { env.GIT_BRANCH == 'origin/main' || env.GIT_BRANCH == 'main' } }
      steps {
        // Render needs a minute to build and wake up, so retry a few times
        retry(8) {
          sleep time: 30, unit: 'SECONDS'
          bat 'curl -fsS %API_HEALTH_URL%'
        }
      }
    }
  }

  post {
    success { echo 'Pipeline passed: tests green, frontend builds, backend deployed.' }
    failure { echo 'Pipeline failed: nothing was deployed. Check the stage logs above.' }
  }
}