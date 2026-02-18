// Synchronization Logic

document.addEventListener('DOMContentLoaded', () => {
    const db = window.offGridDB;
    const syncStatusEl = document.getElementById('sync-status');
    const syncIndicator = syncStatusEl.querySelector('span:first-child');
    const syncText = syncStatusEl.querySelector('span:last-child');
    let syncHandler = null;

    // Load saved sync URL or use default
    // Load saved sync URL or use default
    // USER UPDATE: Hardcoded default to specific IP for reliable mobile sync
    const defaultUrl = 'http://logesh:logeshv%4019@10.210.35.101:5984/offgrid_files';

    // Check if we have a saved URL, but if it was the old localhost default, update it to the new dynamic one
    // Check for old IP in storage and force update to new default
    let savedSyncURL = localStorage.getItem('offgrid-sync-url');
    // const oldIP = '192.168.89.101'; // Legacy
    // const newIP = '192.168.201.101'; // Legacy

    // MEGA FIX: Force update to new IP always for now
    if (savedSyncURL !== defaultUrl) {
        console.log('Forcing update to new default URL:', defaultUrl);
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

    // Open Settings Modal
    function openSettings() {
        const currentUrl = localStorage.getItem('offgrid-sync-url') || defaultUrl;
        // Extract IP and Port from current URL for display
        try {
            const tempUrl = new URL(currentUrl);
            settingsIpInput.value = tempUrl.hostname;
            settingsPortInput.value = tempUrl.port;
        } catch (e) {
            settingsIpInput.value = '10.210.35.101'; // Fallback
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
        const port = settingsPortInput.value.trim();

        if (ip) {
            // Construct new URL
            // Keep the hardcoded credentials for now as they are constant for this setup
            const newUrl = `http://logesh:logeshv%4019@${ip}:${port}/offgrid_files`;

            if (newUrl !== localStorage.getItem('offgrid-sync-url')) {
                localStorage.setItem('offgrid-sync-url', newUrl);
                startSync(newUrl);
            }
            closeSettings();
        } else {
            alert('Please enter a valid IP address.');
        }
    }

    // Event Listeners
    settingsBtn.addEventListener('click', openSettings);
    // Also allow clicking the status text to open settings
    syncStatusEl.style.cursor = 'pointer';
    syncStatusEl.addEventListener('click', openSettings);

    closeSettingsBtn.addEventListener('click', closeSettings);
    saveSettingsBtn.addEventListener('click', saveSettings);

    // Close on click outside
    settingsModal.addEventListener('click', (e) => {
        if (e.target === settingsModal) closeSettings();
    });

    function startSync(remoteURL) {
        if (syncHandler) {
            syncHandler.cancel();
        }

        console.log('Starting sync with:', remoteURL);
        // DEBUG ALERT
        alert('DEBUG: Connecting to...\n' + remoteURL);
        updateSyncUI('syncing');

        syncHandler = db.sync(remoteURL, {
            live: true,
            retry: true
        }).on('change', function (info) {
            console.log('Sync Change info:', JSON.stringify(info));
            updateSyncUI('active');
            window.dispatchEvent(new Event('db-changed'));

            // USER FEEDBACK: Tell them it worked!
            if (info.direction === 'push') {
                console.log('Push sync successful');
                alert('File Uploaded to Laptop! ✅');
            } else {
                console.log('Pull sync successful');
                alert('File Downloaded from Laptop! 📥');
            }
        }).on('paused', function (err) {
            // replication paused (e.g. replication up to date, user went offline)
            if (err) {
                console.error('Sync paused with error:', JSON.stringify(err));
                updateSyncUI('offline'); // Treat network errors as offline, not just generic error
            } else {
                console.log('Sync paused/up-to-date');
                updateSyncUI('online');
            }
        }).on('active', function () {
            console.log('Sync active (transferring data)');
            updateSyncUI('syncing');
        }).on('denied', function (err) {
            console.error('Sync denied:', JSON.stringify(err));
            updateSyncUI('error');
        }).on('complete', function (info) {
            console.log('Sync complete:', JSON.stringify(info));
            updateSyncUI('online');
        }).on('error', function (err) {
            console.error('Sync error:', JSON.stringify(err));
            // Detailed User Feedback
            let errorMsg = 'Sync Error: ' + (err.message || JSON.stringify(err));
            if (err.name === 'unauthorized' || err.status === 401) {
                errorMsg = 'Authentication Failed! Check password.';
            } else if (err.status === 404) {
                errorMsg = 'Database not found (404). Check URL.';
            } else if (err.status === 0 || err.name === 'unknown') {
                errorMsg = 'Connection Failed! Check WiFi & IP.';
            }

            // Only alert if we haven't alerted recently to avoid spam
            if (!window.lastSyncAlert || (Date.now() - window.lastSyncAlert > 10000)) {
                alert(errorMsg);
                window.lastSyncAlert = Date.now();
            }

            updateSyncUI('error'); // Default to offline state on error
        });
    }

    // Expose restart function globally for other modules (like WebRTC) to force sync
    window.restartSync = () => {
        const currentUrl = localStorage.getItem('offgrid-sync-url') || defaultUrl;
        console.log('Restarting sync via global trigger...');
        startSync(currentUrl);
    };

    // Listen for local DB changes (e.g. from P2P) to update UI
    window.addEventListener('db-changed', () => {
        // If we are online/active, show syncing status briefly
        if (syncStatusEl.textContent !== 'Offline') {
            updateSyncUI('syncing');
            // Debounce reset to online
            setTimeout(() => {
                if (syncStatusEl.textContent === 'Syncing...') {
                    updateSyncUI('online');
                }
            }, 2000);
        }
    });

    function updateSyncUI(state) {
        // Remove all color classes
        syncIndicator.classList.remove('bg-gray-400', 'bg-green-500', 'bg-yellow-500', 'bg-red-500');

        switch (state) {
            case 'offline':
                syncIndicator.classList.add('bg-gray-400');
                syncText.textContent = 'Offline';
                break;
            case 'online': // Connected and up to date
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
});
