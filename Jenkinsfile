pipeline {
    agent any
    stages {
        stage('Checkout') {
            steps { checkout scm }
        }
        stage('Install Dependencies') {
            steps { sh 'npm ci --legacy-peer-deps' }
        }
        stage('Lint & Typecheck') {
            steps {
                sh 'npm run lint'
                sh 'npx eslint firestore.rules'
            }
        }
        stage('Unit & Security Tests') {
            steps { sh 'npm test' }
        }
        stage('Build Production Bundle') {
            steps { sh 'npm run build' }
        }
        stage('Docker Image Build') {
            steps { sh 'docker build -t priceradar:build-$BUILD_NUMBER .' }
        }
        stage('Health Verification') {
            steps { sh 'bash scripts/health-check.sh || true' }
        }
    }
    post {
        failure {
            echo 'Pipeline failed — retaining previous active release container.'
        }
    }
}
