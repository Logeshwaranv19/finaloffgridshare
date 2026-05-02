// Main Application Logic

document.addEventListener('DOMContentLoaded', () => {
    const fileInput = document.getElementById('file-input');
    const directFileInput = document.getElementById('direct-file-input');
    const fileListElement = document.getElementById('file-list');
    const db = window.offGridDB;
    console.log('Using PouchDB Adapter:', db.adapter);

    // Load files on startup
    loadFiles();

    // specific handling for direct file share (bypass DB)
    if (directFileInput) {
        directFileInput.addEventListener('change', async (event) => {
            const file = event.target.files[0];
            if (!file) return;

            if (typeof window.sendDirectFile === 'function') {
                await window.sendDirectFile(file);
                directFileInput.value = '';
            } else {
                alert('P2P module not ready. Please connect first.');
                directFileInput.value = '';
            }
        });
    }

    const mainQuickShareInput = document.getElementById('main-quick-share-input');
    if (mainQuickShareInput) {
        mainQuickShareInput.addEventListener('change', (event) => {
            const file = event.target.files[0];
            if (!file) return;

            if (window.openP2PModal) {
                window.pendingQuickShareFile = file;
                window.openP2PModal();
                alert('File ready! Now use "Pair Now" to send it instantly.');
                mainQuickShareInput.value = '';
            }
        });
    }

    // specific handling for file input changes
    if (fileInput) {
        fileInput.addEventListener('change', async (event) => {
            const file = event.target.files[0];
            if (!file) return;

            // SAFETY: Prevent memory crashes for large files in PouchDB
            if (file.size > 50 * 1024 * 1024) {
                alert('File is too large for the Vault (>50MB). Please use Quick Share instead for large files!');
                fileInput.value = '';
                return;
            }

            try {
                // Read file as Blob/Base64
                const fileData = await readFileAsBase64(file);

                // Create document object
                const doc = {
                    _id: new Date().toISOString(), // Simple unique ID
                    name: file.name,
                    type: file.type,
                    size: file.size,
                    createdAt: new Date().toISOString(),
                    _attachments: {
                        [file.name]: {
                            content_type: file.type,
                            data: fileData
                        }
                    }
                };

                // Save to PouchDB
                await db.put(doc);
                console.log('File saved successfully:', doc.name);

                // Refresh list
                loadFiles();
            } catch (err) {
                console.error('Error saving file:', err);
                alert('Failed to save file!');
            }
        });
    }

    // Listen for DB changes from sync or other tabs
    window.addEventListener('db-changed', loadFiles);

    // Also listen for PouchDB changes directly to keep UI fresh across tabs
    db.changes({
        since: 'now',
        live: true,
        include_docs: false
    }).on('change', loadFiles);

    // Function to read file as Base64 (required for PouchDB attachments)
    function readFileAsBase64(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
                // limit file size for prototype performance?
                // For now, accept regular files. strip metadata prefix for simple base64 storage if manual
                // But PouchDB attachments expect base64 string without data URI prefix usually?
                // Actually PouchDB attachments can take Blob directly in some adapters, but for broader compatibility base64 string is safer.
                // The FileReader result includes "data:image/png;base64,..." prefix.
                // PouchDB expects just the base64 part.
                const base64String = reader.result.split(',')[1];
                resolve(base64String);
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    // Helper to convert base64 to Blob
    function base64ToBlob(base64, type) {
        const binStr = atob(base64);
        const len = binStr.length;
        const arr = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
            arr[i] = binStr.charCodeAt(i);
        }
        return new Blob([arr], { type: type });
    }

    // Function to load and display files
    async function loadFiles() {
        if (!fileListElement) return;

        try {
            // Fetch all documents including attachments info
            const result = await db.allDocs({
                include_docs: true,
                attachments: false // PERFORMANCE FIX: Do not load full file data for the list
            });

            if (result.rows.length === 0) {
                fileListElement.innerHTML = `
                    <div class="text-gray-500 text-center col-span-full py-10">
                        No files stored yet. Upload one to get started!
                    </div>`;
                return;
            }

            fileListElement.innerHTML = '';

            result.rows.forEach(row => {
                const doc = row.doc;
                // Filter out corrupted files
                if (!doc.name || doc.name === 'undefined') return;

                const fileCard = createFileCard(doc);
                fileListElement.appendChild(fileCard);
            });

        } catch (err) {
            console.error('Error loading files:', err);
        }
    }


    function createFileCard(doc) {
        const div = document.createElement('div');
        div.className = 'bg-white rounded-3xl shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300 p-5 border border-gray-100 flex flex-col space-y-4';

        const icon = `<svg xmlns="http://www.w3.org/2000/svg" class="h-10 w-10 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>`;

        let dateStr = 'Unknown';
        try { dateStr = new Date(doc.createdAt).toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: 'numeric' }); } catch (e) { }

        let sizeStr = '0 KB';
        if (doc.size) {
            if (doc.size > 1024 * 1024) sizeStr = (doc.size / (1024 * 1024)).toFixed(1) + ' MB';
            else sizeStr = (doc.size / 1024).toFixed(1) + ' KB';
        }

        div.innerHTML = `
            <div class="flex items-start justify-between">
                <div class="bg-blue-50 p-4 rounded-2xl text-blue-600 shrink-0 shadow-inner">
                    ${icon}
                </div>
                <div class="flex items-center space-x-1">
                    <button class="download-btn p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-all" title="Download" data-id="${doc._id}">
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                        </svg>
                    </button>
                    <button class="share-btn p-2 text-gray-400 hover:text-green-600 hover:bg-green-50 rounded-xl transition-all" title="Share" data-id="${doc._id}">
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                        </svg>
                    </button>
                    <button class="send-btn p-2 text-indigo-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all" title="Quick Share" data-id="${doc._id}">
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                        </svg>
                    </button>
                    <button class="delete-btn p-2 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all" title="Delete" data-id="${doc._id}" data-rev="${doc._rev}">
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                    </button>
                </div>
            </div>
            <div class="min-w-0">
                <p class="text-lg font-extrabold text-gray-900 truncate tracking-tight mb-1">${doc.name}</p>
                <div class="flex items-center space-x-2 text-xs text-gray-500 font-semibold bg-gray-50 w-fit px-3 py-1 rounded-full">
                    <span>${sizeStr}</span>
                    <span class="w-1 h-1 bg-gray-300 rounded-full"></span>
                    <span>${dateStr}</span>
                </div>
            </div>
        `;


        // Handle Download (Mobile: Save/Share, Desktop: Download)
        const downloadBtn = div.querySelector('.download-btn');
        downloadBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            try {
                // Fetch the full document with attachments
                const fullDoc = await db.get(doc._id, { attachments: true, binary: true });

                // If file is already stored natively via our streaming logic
                if (fullDoc.externalPath && window.Capacitor && window.Capacitor.isNativePlatform()) {
                    alert(`This large file is already safely stored in your phone's Documents/Offgridshare folder!`);
                    return;
                }

                // Robustly find the attachment for older/small files
                let attachment = null;
                if (fullDoc._attachments) {
                    if (fullDoc._attachments[doc.name]) {
                        attachment = fullDoc._attachments[doc.name];
                    } else {
                        const keys = Object.keys(fullDoc._attachments);
                        if (keys.length > 0) {
                            attachment = fullDoc._attachments[keys[0]];
                        }
                    }
                }

                if (!attachment) throw new Error('File data not found');

                let blobData = attachment.data;
                let base64Data = (typeof blobData === 'string') ? blobData : null;

                // Check if running in Capacitor
                if (window.Capacitor && window.Capacitor.isNativePlatform()) {
                    const { Filesystem, Share } = window.Capacitor.Plugins;

                    // If it's a blob, convert to base64 for native storage
                    if (!base64Data) {
                        const reader = new FileReader();
                        base64Data = await new Promise((resolve) => {
                            reader.onloadend = () => resolve(reader.result.split(',')[1]);
                            reader.readAsDataURL(blobData);
                        });
                    }

                    // Helper to request permissions
                    const requestPerms = async () => {
                        try {
                            if (Filesystem.requestPermissions) {
                                const status = await Filesystem.requestPermissions();
                                return status.publicStorage === 'granted';
                            }
                            return true;
                        } catch (e) {
                            console.warn('Permission request', e);
                            return true;
                        }
                    };
                    await requestPerms();

                    // Strategy 1: Documents Folder (Public Downloads)
                    try {
                        const fileName = doc.name;
                        const savedFile = await Filesystem.writeFile({
                            path: fileName,
                            data: base64Data,
                            directory: 'DOCUMENTS',
                            recursive: true
                        });
                        alert('File saved to Documents folder!');
                        return;
                    } catch (extErr) {
                        console.log('Strategy 1 failed:', extErr);
                    }

                    try {
                        // Strategy: Write to CACHE, then SHARE. This is the most compatible "Save"
                        const fileName = doc.name || 'downloaded_file';
                        const savedFile = await Filesystem.writeFile({
                            path: fileName,
                            data: base64Data,
                            directory: 'CACHE', // Cache is safe on all Android versions
                            recursive: true
                        });

                        // Open Share Dialog so user can pick "Save to..." or share it
                        await Share.share({
                            title: fileName,
                            text: 'Save or Share File',
                            url: savedFile.uri,
                            dialogTitle: 'Save File'
                        });

                        return;

                    } catch (mobileErr) {
                        console.error('Mobile save failed:', mobileErr);
                        if (mobileErr.message && mobileErr.message.includes('canceled')) {
                            // User cancelled share
                        } else {
                            alert('Save Failed: ' + mobileErr.message);
                        }
                    }
                }

                // Browser Fallback (or if Filesystem failed)
                const dataUrl = `data:${doc.type};base64,${base64Data || blobData}`;
                const a = document.createElement('a');
                a.href = dataUrl;
                a.download = doc.name;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);

            } catch (err) {
                console.error('Download error:', err);
                alert('Download failed: ' + err.message);
            }
        });

        // Handle Share (Native Android/iOS)
        const shareBtn = div.querySelector('.share-btn');
        shareBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            try {
                const fullDoc = await db.get(doc._id, { attachments: true, binary: true });
                
                if (window.Capacitor && window.Capacitor.isNativePlatform()) {
                    const { Share, Filesystem } = window.Capacitor.Plugins;
                    let shareUri = null;

                    if (fullDoc.externalPath) {
                        // Large streamed file saved directly to disk
                        const stat = await Filesystem.stat({
                            path: fullDoc.externalPath,
                            directory: fullDoc.directory
                        });
                        shareUri = stat.uri;
                    } else {
                        // Legacy/small file saved in PouchDB
                        const keys = Object.keys(fullDoc._attachments || {});
                        if (keys.length === 0) throw new Error('No file data');
                        const attachment = fullDoc._attachments[keys[0]];
                        let blobData = attachment.data;
                        let base64Data = (typeof blobData === 'string') ? blobData : null;

                        if (!base64Data) {
                            const reader = new FileReader();
                            base64Data = await new Promise((resolve) => {
                                reader.onloadend = () => resolve(reader.result.split(',')[1]);
                                reader.readAsDataURL(blobData);
                            });
                        }

                        const tempPath = `share_${Date.now()}_${doc.name}`;
                        const result = await Filesystem.writeFile({
                            path: tempPath,
                            data: base64Data,
                            directory: 'CACHE'
                        });
                        shareUri = result.uri;
                    }

                    await Share.share({
                        title: doc.name,
                        text: 'Sharing via Offgridshare',
                        url: shareUri,
                        files: [shareUri],
                        dialogTitle: 'Share File'
                    });
                } else if (navigator.share) {
                    const attachment = docData._attachments[doc.name];
                    if (!attachment) throw new Error('Attachment missing');
                    const blob = attachment.data;
                    const file = new File([blob], doc.name, { type: doc.type });
                    await navigator.share({
                        files: [file],
                        title: doc.name,
                        text: 'Sharing via Offgridshare'
                    });
                } else {
                    alert('Sharing not supported on this device.');
                }
            } catch (err) {
                if (err.name !== 'AbortError') {
                    console.error('Share error:', err);
                    alert('Share failed: ' + err.message);
                }
            }
        });

        // Handle Send P2P
        const sendBtn = div.querySelector('.send-btn');
        sendBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            if (typeof window.sendP2PFile === 'function') {
                // Visual feedback
                const originalIcon = sendBtn.innerHTML;
                sendBtn.innerHTML = `<svg class="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                                        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                    </svg>`;
                sendBtn.classList.add('text-indigo-600');

                try {
                    await window.sendP2PFile(doc._id);
                    // Success feedback
                    sendBtn.classList.remove('text-indigo-600');
                    sendBtn.classList.add('text-green-500');
                    setTimeout(() => {
                        sendBtn.innerHTML = originalIcon;
                        sendBtn.classList.remove('text-green-500');
                        sendBtn.classList.add('text-indigo-400');
                    }, 2000);
                } catch (err) {
                    console.error("Failed to send P2P", err);
                    alert("Failed to send file via P2P. Make sure you are connected.");
                    sendBtn.innerHTML = originalIcon;
                }
            } else {
                console.error('P2P function not ready');
                alert('P2P Module not loaded');
            }
        });

        // Handle delete
        const deleteBtn = div.querySelector('.delete-btn');
        deleteBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            if (confirm('Delete this file?')) {
                try {
                    await db.remove(doc._id, doc._rev);
                    loadFiles();
                } catch (err) {
                    console.error('Error deleting file:', err);
                }
            }
        });

        // REMOVED card click listener to prevent accidental downloads

        return div;
    }
    // Handle Electron Server IP
    if (window.electronAPI) {
        window.electronAPI.onServerIP((ip) => {
            console.log('Received Server IP from Electron:', ip);
            const serverQrDiv = document.getElementById('server-qr');
            const serverQrContainer = document.getElementById('server-qr-container');
            const serverIpText = document.getElementById('server-ip-text');
            const scanServerBtn = document.getElementById('scan-server-btn');

            if (serverQrDiv) {
                serverQrDiv.innerHTML = '';
                new QRCode(serverQrDiv, {
                    text: ip,
                    width: 150,
                    height: 150
                });
                serverQrContainer.classList.remove('hidden');
                serverIpText.textContent = ip;
                if (scanServerBtn) scanServerBtn.classList.add('hidden'); // Laptop doesn't need to scan itself
            }
        });
    }
});
