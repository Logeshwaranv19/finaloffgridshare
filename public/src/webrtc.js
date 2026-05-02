// WebRTC Logic for Peer-to-Peer File Sharing

document.addEventListener('DOMContentLoaded', () => {
    // UI Elements
    // UI Elements
    const quickShareHeaderBtn = document.getElementById('quick-share-header-btn');
    const quickShareMainBtn = document.getElementById('quick-share-main-btn');
    const p2pModal = document.getElementById('p2p-modal');
    const closeP2PModal = document.getElementById('close-p2p-modal');
    const myPeerIdInput = document.getElementById('my-peer-id');
    const copyOfferBtn = document.getElementById('copy-offer-btn');
    const partnerPeerIdInput = document.getElementById('partner-peer-id');
    const connectBtn = document.getElementById('connect-btn');
    const statusMsg = document.getElementById('p2p-status-msg');

    let peerConnection = null;
    let dataChannel = null;
    const config = {
        iceServers: [
            // { urls: 'stun:stun.l.google.com:19302' } 
            // Commented out public STUN for strictly offline/LAN usage to avoid timeout errors.
            // Browsers/Electron will use host candidates (LAN IP) for local connection.
        ]
    };

    // Modal Handling
    const openP2PModal = () => {
        p2pModal.classList.remove('hidden');
        initializePeerConnection();
    };

    window.openP2PModal = openP2PModal;

    if (quickShareHeaderBtn) quickShareHeaderBtn.addEventListener('click', openP2PModal);
    if (quickShareMainBtn) quickShareMainBtn.addEventListener('click', openP2PModal);

    closeP2PModal.addEventListener('click', () => {
        p2pModal.classList.add('hidden');
        // Optional: close connection? Maybe keep it running in background.
    });

    copyOfferBtn.addEventListener('click', () => {
        myPeerIdInput.select();
        document.execCommand('copy');
        statusMsg.textContent = 'Copied to clipboard! Share this with your peer.';
    });

    // Helper: Compress string (JSON) to base64 using GZIP
    async function compressSignal(string) {
        const stream = new Blob([string]).stream();
        const compressedReadableStream = stream.pipeThrough(new CompressionStream('gzip'));
        const response = await new Response(compressedReadableStream);
        const blob = await response.blob();

        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => {
                // reader.result is "data:application/octet-stream;base64,....."
                // Split to get just base64
                resolve(reader.result.split(',')[1]);
            };
            reader.readAsDataURL(blob);
        });
    }

    // Helper: Decompress base64 to string (JSON) using GZIP
    async function decompressSignal(base64) {
        try {
            // Convert base64 to Uint8Array
            const binaryString = atob(base64);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
                bytes[i] = binaryString.charCodeAt(i);
            }

            const stream = new Blob([bytes]).stream();
            const decompressedReadableStream = stream.pipeThrough(new DecompressionStream('gzip'));
            const response = await new Response(decompressedReadableStream);
            const text = await response.text();
            return text;
        } catch (err) {
            console.warn('Decompression failed, maybe it is legacy uncompressed JSON?', err);
            // Fallback: try decoding as raw base64 JSON (legacy format)
            try {
                return atob(base64);
            } catch (e) {
                throw err;
            }
        }
    }

    connectBtn.addEventListener('click', async () => {
        const partnerData = partnerPeerIdInput.value.trim();
        if (!partnerData) return;

        try {
            // Try to decompress first (new format), if fails helper falls back to plain base64 decode
            const jsonString = await decompressSignal(partnerData);
            const data = JSON.parse(jsonString);

            if (data.type === 'offer') {
                await handleOffer(data);
            } else if (data.type === 'answer') {
                await handleAnswer(data);
            } else {
                statusMsg.textContent = 'Invalid data format.';
            }
        } catch (err) {
            console.error(err);
            statusMsg.textContent = 'Error parsing partner ID.';
        }
    });

    const scanIdBtn = document.getElementById('scan-id-btn');
    const p2pQrContainer = document.getElementById('p2p-qr-container');
    const p2pQrDiv = document.getElementById('p2p-qr');

    scanIdBtn.addEventListener('click', () => {
        if (window.openQRScanner) {
            window.openQRScanner(data => {
                partnerPeerIdInput.value = data;
                connectBtn.click(); // Auto connect after scan
            });
        }
    });

    // WebRTC Logic
    async function initializePeerConnection() {
        if (peerConnection) return; // Already initialized

        peerConnection = new RTCPeerConnection(config);

        // Setup Data Channel (Initiator side usually, but we can be flexible)
        // We'll Create Data Channel immediately so we are ready to be the Offerer
        dataChannel = peerConnection.createDataChannel("fileTransfer");
        setupDataChannel(dataChannel);

        peerConnection.ondatachannel = (event) => {
            // Receiver side gets the channel
            setupDataChannel(event.channel);
        };

        peerConnection.onicecandidate = (event) => {
            if (!event.candidate) {
                // All candidates gathered
                generateSignalString();
            }
        };

        peerConnection.onconnectionstatechange = () => {
            console.log('Connection State:', peerConnection.connectionState);
            const p2pBtn = document.getElementById('quick-share-header-btn');
            switch(peerConnection.connectionState) {
                case 'connected':
                    statusMsg.textContent = 'P2P Link Active!';
                    if (p2pBtn) p2pBtn.classList.add('bg-green-600');
                    break;
                case 'disconnected':
                case 'failed':
                    statusMsg.textContent = 'Connection Failed. Try again.';
                    if (p2pBtn) {
                        p2pBtn.classList.remove('bg-green-600');
                        p2pBtn.classList.add('bg-red-600');
                    }
                    break;
            }
        };

        peerConnection.oniceconnectionstatechange = () => {
            if (peerConnection.iceConnectionState === 'failed') {
                statusMsg.textContent = 'Network check failed. Ensure same Wi-Fi.';
                peerConnection.restartIce();
            }
        };

        // Create Offer automatically to be ready
        createOffer();
    }

    async function createOffer() {
        if (!peerConnection) initializePeerConnection();
        const offer = await peerConnection.createOffer();
        await peerConnection.setLocalDescription(offer);
        statusMsg.textContent = 'Generating ID... (waiting for ICE candidates)';
    }

    async function handleOffer(offer) {
        if (!peerConnection) initializePeerConnection();
        await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));

        const answer = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(answer);

        // Wait for ICE gathering to complete for the Answer too
        // onicecandidate will trigger generateSignalString -> which updates UI with Answer code
        statusMsg.textContent = 'Generating Answer... (Copy or show QR to sender)';
    }

    async function handleAnswer(answer) {
        await peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
        statusMsg.textContent = 'Connected!';
    }

    async function generateSignalString() {
        if (!peerConnection.localDescription) return;
        const json = JSON.stringify(peerConnection.localDescription);
        const encoded = await compressSignal(json);
        myPeerIdInput.value = encoded;

        // Generate QR Code
        p2pQrDiv.innerHTML = '';
        new QRCode(p2pQrDiv, {
            text: encoded,
            width: 300,
            height: 300,
            colorDark: "#000000",
            colorLight: "#ffffff",
            correctLevel: QRCode.CorrectLevel.L // Low correction to keep QR simple for long signals
        });
        // p2pQrContainer.classList.remove('hidden'); // DISABLED: Only show when button is clicked

        if (peerConnection.localDescription.type === 'offer') {
            statusMsg.textContent = 'Ready to Connect. Scan or Copy your ID.';
        } else {
            statusMsg.textContent = 'Answer generated. Scan or Copy back to peer.';
        }
    }

    // Toggle QR Code Display
    const showQrBtn = document.getElementById('show-qr-btn');
    if (showQrBtn) {
        showQrBtn.addEventListener('click', () => {
            if (myPeerIdInput.value && myPeerIdInput.value !== 'Generating...') {
                p2pQrContainer.classList.toggle('hidden');
            } else {
                alert('Still generating ID. Please wait a second.');
            }
        });
    }

    function setupDataChannel(channel) {
        dataChannel = channel; // IMPORTANT: Update global reference
        channel.binaryType = 'arraybuffer'; 
        channel.onerror = (err) => {
            console.error('Data Channel Error:', err);
            statusMsg.textContent = 'Data Link Error. Refreshing...';
        };

        channel.onclose = () => {
            console.log('Data Channel Closed');
            const p2pActions = document.getElementById('p2p-actions');
            if (p2pActions) p2pActions.classList.add('hidden');
            statusMsg.textContent = 'Peer Disconnected.';
        };

        channel.onopen = () => {
            console.log('Data Channel Open');
            statusMsg.textContent = 'P2P Link Established!';
            const p2pActions = document.getElementById('p2p-actions');
            if (p2pActions) p2pActions.classList.remove('hidden');

            // NEW: Automatically send the file if it was picked from the main screen "Quick Share" button
            if (window.pendingQuickShareFile) {
                console.log('Auto-sending pending Quick Share file...');
                const file = window.pendingQuickShareFile;
                window.pendingQuickShareFile = null; // Reset
                // Small delay to ensure channel is ready for binary data
                setTimeout(() => {
                    window.sendDirectFile(file);
                }, 500);
            }
        };

        channel.onmessage = async (event) => {
            const data = event.data;

            if (typeof data === 'string' && data.startsWith('META:')) {
                window.incomingFileMeta = JSON.parse(data.substring(5));
                window.incomingFileBuffer = [];
                window.incomingWebBuffer = [];
                window.incomingFileBufferLen = 0;
                window.incomingFileReceivedBytes = 0;
                
                // If native, initialize an empty file first to ensure directory exists
                if (window.Capacitor && window.Capacitor.isNativePlatform()) {
                    const { Filesystem } = window.Capacitor.Plugins;
                    await Filesystem.writeFile({
                        path: `Offgridshare/${window.incomingFileMeta.name}`,
                        data: '',
                        directory: 'DOCUMENTS',
                        recursive: true
                    }).catch(e => console.log('Init write error', e));
                }
                statusMsg.textContent = 'Receiving: 0%';
            } else if (data instanceof ArrayBuffer) {
                if (window.incomingFileMeta) {
                    window.incomingFileBuffer.push(data);
                    window.incomingFileBufferLen += data.byteLength;

                    // Flush to disk every 20MB to reduce Base64 conversion overhead (Much Faster)
                    if (window.incomingFileBufferLen >= 20 * 1024 * 1024) {
                        await flushBufferToDisk();
                    }
                }
            } else if (typeof data === 'string' && data === 'END') {
                await flushBufferToDisk();
                await saveReceivedFileNative(window.incomingFileMeta);
            }
        };
    }

    async function flushBufferToDisk() {
        if (window.incomingFileBuffer.length === 0) return;
        
        let blob = new Blob(window.incomingFileBuffer);
        window.incomingFileBuffer = [];
        window.incomingFileReceivedBytes += window.incomingFileBufferLen;
        window.incomingFileBufferLen = 0;

        let percent = ((window.incomingFileReceivedBytes / window.incomingFileMeta.size) * 100).toFixed(1);
        statusMsg.textContent = `Receiving: ${Math.min(percent, 100)}%`;

        if (window.Capacitor && window.Capacitor.isNativePlatform()) {
            const { Filesystem } = window.Capacitor.Plugins;
            const reader = new FileReader();
            const base64 = await new Promise(res => {
                reader.onloadend = () => res(reader.result.split(',')[1]);
                reader.readAsDataURL(blob);
            });
            
            await Filesystem.appendFile({
                path: `Offgridshare/${window.incomingFileMeta.name}`,
                data: base64,
                directory: 'DOCUMENTS'
            }).catch(e => console.error('Append err:', e));
        } else {
            // For web fallback, keep in RAM
            window.incomingWebBuffer.push(blob);
        }
    }

    async function saveReceivedFileNative(meta) {
        console.log('Attempting to save received file metadata:', meta);
        if (!window.offGridDB) {
            alert('Error: Database not initialized.');
            return;
        }

        try {
            const db = window.offGridDB;
            const docId = 'file_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
            const finalName = meta.name || 'unnamed_file';

            let doc = {
                _id: docId,
                name: finalName,
                type: meta.type || 'application/octet-stream',
                size: meta.size || window.incomingFileReceivedBytes,
                createdAt: new Date().toISOString(),
                source: 'p2p'
            };

            if (window.Capacitor && window.Capacitor.isNativePlatform()) {
                // We saved the actual file directly to DOCUMENTS/Offgridshare/
                doc.externalPath = `Offgridshare/${finalName}`;
                doc.directory = 'DOCUMENTS';
            } else {
                // Web Fallback: save to PouchDB attachments
                const finalBlob = new Blob(window.incomingWebBuffer, { type: meta.type });
                const reader = new FileReader();
                const base64 = await new Promise(res => {
                    reader.onloadend = () => res(reader.result.split(',')[1]);
                    reader.readAsDataURL(finalBlob);
                });
                doc._attachments = {
                    [finalName]: {
                        content_type: meta.type || 'application/octet-stream',
                        data: base64
                    }
                };
            }

            if (meta.mode === 'direct') {
                console.log('Quick Share: Skipping PouchDB record as requested.');
                alert(`Direct Share Success! ✅\nFile saved to: Documents/Offgridshare/${finalName}`);
                statusMsg.textContent = 'Ready';
                return; // BYPASS POUCHDB
            }

            await db.put(doc);
            window.dispatchEvent(new Event('db-changed'));
            alert(`File "${finalName}" Saved to Vault! ✅`);
            statusMsg.textContent = 'Ready';

            const syncStatusEl = document.getElementById('sync-status');
            if (syncStatusEl) {
                const syncIndicator = syncStatusEl.querySelector('span:first-child');
                const syncText = syncStatusEl.querySelector('span:last-child');
                if (syncIndicator && syncText) {
                    syncIndicator.className = 'w-2 h-2 rounded-full bg-yellow-500';
                    syncText.textContent = 'Syncing...';
                }
            }

        } catch (err) {
            console.error('Critical Error saving file:', err);
            alert('Critical Error: ' + err.message);
        }
    }

    // Auto Connect Logic
    const autoConnectBtn = document.getElementById('auto-connect-btn');
    if (autoConnectBtn) {
        autoConnectBtn.addEventListener('click', () => {
            if (navigator.onLine === false || document.getElementById('sync-status').innerText.includes('Offline')) {
                alert('Auto Connect requires a network connection to a CouchDB server. Please use manual "Copy Offer" mode for purely offline P2P.');
                return;
            }
            statusMsg.textContent = 'Auto-connecting via Sync...';
            autoConnect();
        });
    }

    async function autoConnect() {
        if (!peerConnection) initializePeerConnection();

        const db = window.offGridDB;
        const SIGNAL_DOC_ID = '_p2p_signal';

        // 1. Check if a signal request exists
        try {
            const doc = await db.get(SIGNAL_DOC_ID);

            // If doc exists and is relatively new (less than 1 min old), try to answer
            const isRecent = (new Date() - new Date(doc.timestamp)) < 60000;

            if (isRecent && doc.type === 'offer' && !doc.answer) {
                // I am the Answerer
                console.log('Found remote offer, generating answer...');
                statusMsg.textContent = 'Found peer! Connecting...';
                const offer = JSON.parse(doc.data);

                // Handle Offer
                await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
                const answer = await peerConnection.createAnswer();
                await peerConnection.setLocalDescription(answer);

                // Post Answer
                doc.answer = JSON.stringify(answer);
                doc.answerTimestamp = new Date().toISOString();
                await db.put(doc);
                statusMsg.textContent = 'Answer sent! Waiting for connection...';

            } else if (isRecent && doc.type === 'offer' && doc.answer) {
                statusMsg.textContent = 'Session busy. Try again or wait.';
            } else {
                // Old doc, start fresh as Offerer
                throw { name: 'not_found' };
            }

        } catch (err) {
            // No valid signal found, so I become the Offerer
            console.log('No active signal, creating offer...');
            statusMsg.textContent = 'Creating room. Ask peer to Auto Connect.';

            const offer = await peerConnection.createOffer();
            await peerConnection.setLocalDescription(offer);

            // Wait for ICE candidates?
            // Simple approach: save what we have, update later? 
            // Better: waitForIceGathering using a promise or timeout

            setTimeout(async () => {
                // Push parsed offer to DB
                try {
                    const existing = await db.get(SIGNAL_DOC_ID).catch(() => ({ _id: SIGNAL_DOC_ID }));
                    existing.type = 'offer';
                    existing.data = JSON.stringify(peerConnection.localDescription);
                    existing.timestamp = new Date().toISOString();
                    existing.answer = null; // Clear old answers
                    await db.put(existing);

                    // Now watch for changes to get the answer
                    watchForAnswer(SIGNAL_DOC_ID);
                } catch (e) { console.error(e); }
            }, 1000); // Small delay to gather candidates
        }
    }

    function watchForAnswer(docId) {
        const db = window.offGridDB;
        statusMsg.textContent = 'Waiting for peer to join...';

        const changes = db.changes({
            since: 'now',
            live: true,
            include_docs: true,
            doc_ids: [docId]
        }).on('change', async (change) => {
            if (change.doc.answer) {
                console.log('Received answer via Sync!');
                const answer = JSON.parse(change.doc.answer);
                if (!peerConnection.currentRemoteDescription) {
                    await peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
                    statusMsg.textContent = 'Connected via Auto-Sync!';
                    changes.cancel(); // Stop watching
                }
            }
        });
    }

    // Send File functionality
    // We need to expose a way to send file from the UI
    // app.js handles the file list. Maybe we add a "Send" button on each card?
    // Or just a global "Send File" in P2P modal for testing?

    // Let's attach a global sender
    window.sendP2PFile = async (docId) => {
        if (!dataChannel || dataChannel.readyState !== 'open') {
            alert('P2P not connected!');
            return;
        }

        const db = window.offGridDB;
        const doc = await db.get(docId, { attachments: true, binary: true });
        const attachment = doc._attachments[doc.name]; 
        const blob = attachment.data;

        // 1. Send Meta
        const meta = { name: doc.name, type: doc.type, size: doc.size };
        dataChannel.send(`META:${JSON.stringify(meta)}`);

        // 2. Stream Data Chunk by Chunk (OPTIMIZED for speed)
        const CHUNK_SIZE = 64 * 1024; // 64KB chunks
        const MAX_BUFFER = 1 * 1024 * 1024; // 1MB buffer threshold
        let offset = 0;
        dataChannel.bufferedAmountLowThreshold = 256 * 1024; // 256KB
        
        statusMsg.textContent = 'Vault Sending: 0%';

        const sendNextChunk = async () => {
            try {
                while (offset < doc.size) {
                    if (dataChannel.bufferedAmount > MAX_BUFFER) {
                        dataChannel.onbufferedamountlow = () => {
                            dataChannel.onbufferedamountlow = null;
                            sendNextChunk();
                        };
                        return;
                    }

                    const slice = blob.slice(offset, offset + CHUNK_SIZE);
                    const buffer = await slice.arrayBuffer();
                    
                    if (dataChannel.readyState !== 'open') return;
                    dataChannel.send(buffer);
                    offset += buffer.byteLength;

                    if (offset % (CHUNK_SIZE * 8) === 0 || offset >= doc.size) {
                        let percent = ((offset / doc.size) * 100).toFixed(1);
                        statusMsg.textContent = `Vault Sending: ${Math.min(percent, 100)}%`;
                    }
                }

                dataChannel.send('END');
                statusMsg.textContent = 'Vault File Sent!';
                alert('Quick Share: Vault File Sent! ✅');
            } catch (err) {
                console.error('Vault send error:', err);
                statusMsg.textContent = 'Send Failed';
            }
        };

        sendNextChunk();
    };

    // New Direct Send Function (Bypasses DB, Supports 500MB+ Streams)
    window.sendDirectFile = async (file) => {
        if (!dataChannel || dataChannel.readyState !== 'open') {
            alert('P2P not connected!');
            return;
        }

        // 1. Send Meta with mode='direct'
        const meta = { name: file.name, type: file.type, size: file.size, mode: 'direct' };
        dataChannel.send(`META:${JSON.stringify(meta)}`);

        // 2. Stream Data Chunk by Chunk (OPTIMIZED for maximum speed)
        const CHUNK_SIZE = 128 * 1024; // 128KB chunks
        const MAX_BUFFER = 4 * 1024 * 1024; // 4MB buffer threshold (Allow more pipelining)
        let offset = 0;
        dataChannel.bufferedAmountLowThreshold = 512 * 1024; // 512KB threshold
        
        statusMsg.textContent = 'Sending: 0%';

        const sendNextChunk = async () => {
            try {
                while (offset < file.size) {
                    // Pipeline chunks until we hit the 1MB threshold
                    if (dataChannel.bufferedAmount > MAX_BUFFER) {
                        dataChannel.onbufferedamountlow = () => {
                            dataChannel.onbufferedamountlow = null;
                            sendNextChunk();
                        };
                        return;
                    }

                    const slice = file.slice(offset, offset + CHUNK_SIZE);
                    const buffer = await slice.arrayBuffer();
                    
                    if (dataChannel.readyState !== 'open') return;
                    dataChannel.send(buffer);
                    offset += buffer.byteLength;

                    // Update UI every ~512KB
                    if (offset % (CHUNK_SIZE * 8) === 0 || offset >= file.size) {
                        let percent = ((offset / file.size) * 100).toFixed(1);
                        statusMsg.textContent = `Sending: ${Math.min(percent, 100)}%`;
                    }
                }

                // 3. Send End
                dataChannel.send('END');
                console.log('Quick Share stream finished');
                statusMsg.textContent = 'File Sent!';
                alert('Quick Share: File Sent Successfully! ✅');
            } catch (err) {
                console.error('Send error:', err);
                statusMsg.textContent = 'Send Failed';
            }
        };

        sendNextChunk();
    };
});
