// Synchronization Logic

document.addEventListener('DOMContentLoaded', () => {
    const db = window.offGridDB;
    const syncStatusEl = document.getElementById('sync-status');
    const syncIndicator = syncStatusEl.querySelector('span:first-child');
    const syncText = syncStatusEl.querySelector('span:last-child');
    let syncHandler = null;

    // Load saved sync URL or use default
    const defaultUrl = 'http://logesh:logeshv%4019@10.210.35.101:5984/offgrid_files';

    let savedSyncURL = localStorage.getItem('offgrid-sync-url');

    // If no saved URL, use the default
    if (!savedSyncURL) {
        savedSyncURL = defaultUrl;
        localStorage.setItem('offgrid-sync-url', defaultUrl);
    }

    if (savedSyncURL) {
        startSync(savedSyncURL);
    }

    // Settings UI Elements
    const settingsBtn = document.getElementById('settings-btn');
    const settingsModal = document.getElementById('settings-modal');
    const closeSettingsBtn = document.getElementById('close-settings-btn');
    const saveSettingsBtn = document.getElementById('save-settings-btn');
    const settingsIpInput = document.getElementById('settings-ip');
    const settingsPortInput = document.getElementById('settings-port');
    const scanServerBtn = document.getElementById('scan-server-btn');

    // QR Scanner Elements
    const scannerContainer = document.getElementById('scanner-container');
    const qrVideo = document.getElementById('qr-video');
    const closeScannerBtn = document.getElementById('close-scanner-btn');
    let qrScanner = null;

    QrScanner.WORKER_PATH = './qr-scanner-worker.min.js';

    function openScanner(callback) {
        // ERROR CHECK: Browser camera access usually requires HTTPS or Localhost
        if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
            console.warn('Camera access might be blocked due to insecure origin.');
        }

        scannerContainer.classList.remove('hidden');
        qrScanner = new QrScanner(qrVideo, result => {
            console.log('Decoded QR:', result.data);
            callback(result.data);
            closeScanner();
        }, { 
            returnDetailedScanResult: true,
            highlightScanRegion: true,
            highlightCodeOutline: true,
            maxScansPerSecond: 5
        });
        qrScanner.start().catch(err => {
            console.error('QR Scanner start error:', err);
            alert('Camera Error: Please check permissions or use a secure connection (HTTPS).');
            closeScanner();
        });
    }

    window.openQRScanner = openScanner;

    function closeScanner() {
        if (qrScanner) {
            qrScanner.stop();
            qrScanner.destroy();
            qrScanner = null;
        }
        scannerContainer.classList.add('hidden');
    }

    closeScannerBtn.addEventListener('click', closeScanner);

    scanServerBtn.addEventListener('click', () => {
        openScanner(data => {
            // Assume the QR data is just the IP address
            if (data.includes(':') && !data.includes('http')) {
                // Might be IP:Port
                const parts = data.split(':');
                settingsIpInput.value = parts[0];
                settingsPortInput.value = parts[1];
            } else if (data.includes('http')) {
                // Might be full URL
                try {
                    const url = new URL(data);
                    settingsIpInput.value = url.hostname;
                    settingsPortInput.value = url.port || '5984';
                } catch (e) {
                    settingsIpInput.value = data;
                }
            } else {
                settingsIpInput.value = data;
            }
            // Trigger save automatically? 
            saveSettings();
        });
    });

    // Open Settings Modal
    function openSettings() {
        const currentUrl = localStorage.getItem('offgrid-sync-url') || defaultUrl;
        try {
            const tempUrl = new URL(currentUrl);
            settingsIpInput.value = tempUrl.hostname;
            settingsPortInput.value = tempUrl.port || '5984';
        } catch (e) {
            settingsIpInput.value = '10.210.35.101';
            settingsPortInput.value = '5984';
        }
        settingsModal.classList.remove('hidden');
    }

    // Close Settings Modal
    function closeSettings() {
        settingsModal.classList.add('hidden');
    }

    // Save Settings
    function saveSettings() {
        const ip = settingsIpInput.value.trim();
        const port = settingsPortInput.value.trim() || '5984';

        if (ip) {
            const newUrl = `http://logesh:logeshv%4019@${ip}:${port}/offgrid_files`;
            localStorage.setItem('offgrid-sync-url', newUrl);
            startSync(newUrl);
            closeSettings();
        } else {
            alert('Please enter a valid IP address.');
        }
    }

    // Event Listeners
    settingsBtn.addEventListener('click', openSettings);
    syncStatusEl.style.cursor = 'pointer';
    syncStatusEl.addEventListener('click', openSettings);
    closeSettingsBtn.addEventListener('click', closeSettings);
    saveSettingsBtn.addEventListener('click', saveSettings);

    settingsModal.addEventListener('click', (e) => {
        if (e.target === settingsModal) closeSettings();
    });

    function startSync(remoteURL) {
        if (syncHandler) {
            syncHandler.cancel();
        }

        console.log('Starting sync with:', remoteURL);
        updateSyncUI('syncing');

        syncHandler = db.sync(remoteURL, {
            live: true,
            retry: true
        }).on('change', function (info) {
            updateSyncUI('active');
            window.dispatchEvent(new Event('db-changed'));
            if (info.direction === 'push') {
                console.log('Push sync successful');
            }
        }).on('paused', function (err) {
            if (err) {
                updateSyncUI('offline');
            } else {
                updateSyncUI('online');
            }
        }).on('active', function () {
            updateSyncUI('syncing');
        }).on('error', function (err) {
            console.error('Sync error:', err);
            updateSyncUI('error');
        });
    }

    window.restartSync = () => {
        const currentUrl = localStorage.getItem('offgrid-sync-url') || defaultUrl;
        startSync(currentUrl);
    };

    window.addEventListener('db-changed', () => {
        if (syncStatusEl.textContent !== 'Offline') {
            updateSyncUI('syncing');
            setTimeout(() => {
                if (syncStatusEl.textContent === 'Syncing...') {
                    updateSyncUI('online');
                }
            }, 2000);
        }
    });

    function updateSyncUI(state) {
        syncIndicator.classList.remove('bg-gray-400', 'bg-green-500', 'bg-yellow-500', 'bg-red-500');
        switch (state) {
            case 'offline':
                syncIndicator.classList.add('bg-gray-400');
                syncText.textContent = 'Offline';
                break;
            case 'online':
                syncIndicator.classList.add('bg-green-500');
                syncText.textContent = 'Synced';
                break;
            case 'syncing':
            case 'active':
                syncIndicator.classList.add('bg-yellow-500');
                syncText.textContent = 'Syncing...';
                break;
            case 'error':
                syncIndicator.classList.add('bg-red-500');
                syncText.textContent = 'Sync Error';
                break;
        }
    }

    // Expose openScanner globally for other modules
    window.openQRScanner = openScanner;
});
