// WebRTC Logic for Peer-to-Peer File Sharing

document.addEventListener('DOMContentLoaded', () => {
    // UI Elements
    const p2pBtn = document.getElementById('p2p-btn');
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
    p2pBtn.addEventListener('click', () => {
        p2pModal.classList.remove('hidden');
        initializePeerConnection();
    });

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
            if (event.candidate) {
                // Wait for all candidates (simple approach for copy-paste)
                // console.log("New candidate");
            } else {
                // All candidates gathered
                generateSignalString();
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
        statusMsg.textContent = 'Generating Answer... (Copy this back to sender)';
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

        if (peerConnection.localDescription.type === 'offer') {
            statusMsg.textContent = 'Ready to Connect. Copy your ID to peer.';
        } else {
            statusMsg.textContent = 'Answer generated. Copy this back to peer.';
        }
    }

    function setupDataChannel(channel) {
        channel.binaryType = 'arraybuffer'; // Ensure we receive ArrayBuffers, not Blobs
        channel.onopen = () => {
            console.log('Data Channel Open');
            statusMsg.textContent = 'P2P Link Established!';
            p2pBtn.classList.add('text-green-600');

            // Enable file sending features here if we wanted to separate P2P send
            // For now, we listen for data
        };

        channel.onmessage = async (event) => {
            // Handle incoming data
            // Simple protocol: String "META:JSON" or Binary Blob
            const data = event.data;

            if (typeof data === 'string' && data.startsWith('META:')) {
                // Metadata received, prepare for binary
                window.incomingFileMeta = JSON.parse(data.substring(5));
                window.incomingFileBuffer = [];
                console.log('Receiving file:', window.incomingFileMeta.name);
            } else if (data instanceof ArrayBuffer) {
                // Binary chunk
                // For simplicity assuming single chunk or we just aggregate
                // But dataChannel has limits (16KB-64KB chunks usually). 
                // For this prototype, assume small files or re-assemble logic needed.
                // Simplest: PouchDB sync logic handles replication? 
                // USER REQUEST says: "Data streams directly RAM-to-RAM via WebRTC, then saves to the recipient's local PouchDB."

                // Let's implement simple chunk reassembly for files
                if (window.incomingFileMeta) {
                    window.incomingFileBuffer.push(data);

                    // Check if done (we need size tracking, simple prototype assumption: one-shot or end marker?)
                    // Let's assume we receive all pieces. 
                    // To keep it robust, we should send a dedicated "END" message or track bytes.

                    // For prototype: Just handle small single-chunk files or implementing a simple "END" marker
                }
            } else if (typeof data === 'string' && data === 'END') {
                // File Transfer Complete
                const blob = new Blob(window.incomingFileBuffer, { type: window.incomingFileMeta.type });
                saveReceivedFile(blob, window.incomingFileMeta);
                window.incomingFileMeta = null;
                window.incomingFileBuffer = [];
                alert('File received via P2P!');
            }
        };
    }

    async function saveReceivedFile(blob, meta) {
        console.log('Attempting to save received file:', meta);

        if (!window.offGridDB) {
            alert('Error: Database not initialized. Cannot save file.');
            return;
        }

        try {
            const db = window.offGridDB;

            // Convert Blob to Base64
            const reader = new FileReader();
            reader.onloadend = async () => {
                try {
                    const base64 = reader.result.split(',')[1];
                    // Use timestamp + random for unique ID
                    const docId = 'file_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
                    const finalName = meta.name || 'unnamed_file';

                    const doc = {
                        _id: docId,
                        name: finalName,
                        type: meta.type || 'application/octet-stream',
                        size: meta.size || blob.size,
                        createdAt: new Date().toISOString(),
                        source: 'p2p',
                        _attachments: {
                            [finalName]: {
                                content_type: meta.type || 'application/octet-stream',
                                data: base64
                            }
                        }
                    };

                    // Put to local PouchDB
                    const response = await db.put(doc);
                    console.log('File saved to PouchDB:', response);

                    // VERIFY STORAGE
                    try {
                        await db.get(response.id);
                        console.log('Verification successful: Document exists.');
                    } catch (verifyErr) {
                        throw new Error('Verification failed: ' + verifyErr.message);
                    }

                    // Trigger refresh
                    window.dispatchEvent(new Event('db-changed'));
                    alert(`File "${finalName}" Saved to My Files! ✅`);

                    // Force UI update and Sync
                    const syncStatusEl = document.getElementById('sync-status');
                    if (syncStatusEl) {
                        const syncIndicator = syncStatusEl.querySelector('span:first-child');
                        const syncText = syncStatusEl.querySelector('span:last-child');
                        if (syncIndicator && syncText) {
                            syncIndicator.className = 'w-2 h-2 rounded-full bg-yellow-500';
                            syncText.textContent = 'Syncing...';
                        }
                    }

                    // Explicitly trigger sync if possible (logic in sync.js usually listens to db-changed, but we can try to force it via DOM event or global if available)
                    // The 'db-changed' event usually triggers UI reload, but sync might be continuous.

                } catch (err) {
                    console.error('Error in save logic:', err);
                    alert('Failed to save file: ' + err.message);
                }
            };
            reader.readAsDataURL(blob);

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
        // ... existing sendP2PFile logic ...
        if (!dataChannel || dataChannel.readyState !== 'open') {
            alert('P2P not connected!');
            return;
        }

        const db = window.offGridDB;
        const doc = await db.get(docId, { attachments: true, binary: true });
        const attachment = doc._attachments[doc.name]; // Assuming one attachment
        const blob = attachment.data;

        // 1. Send Meta
        const meta = { name: doc.name, type: doc.type, size: doc.size };
        dataChannel.send(`META:${JSON.stringify(meta)}`);

        // 2. Send Data (Chunking for large files)
        // const chunkSize = 16384; 
        // For prototype, try sending directly. Chrome handles larger messages (up to 256KB safely, sometimes more)
        // If file is large, we MUST chunk.

        const arrayBuffer = await blob.arrayBuffer();
        const MAX_CHUNK = 16 * 1024; // 16KB safe limit
        for (let i = 0; i < arrayBuffer.byteLength; i += MAX_CHUNK) {
            dataChannel.send(arrayBuffer.slice(i, i + MAX_CHUNK));
        }

        // 3. Send End
        dataChannel.send('END');
        console.log('File sent via P2P');
        alert('File Sent!');
    };

    // New Direct Send Function (Bypasses DB)
    window.sendDirectFile = async (file) => {
        if (!dataChannel || dataChannel.readyState !== 'open') {
            alert('P2P not connected!');
            return;
        }

        // 1. Send Meta with mode='direct'
        const meta = { name: file.name, type: file.type, size: file.size, mode: 'direct' };
        dataChannel.send(`META:${JSON.stringify(meta)}`);

        // 2. Send Data
        const arrayBuffer = await file.arrayBuffer();
        const MAX_CHUNK = 16 * 1024; // 16KB safe limit
        for (let i = 0; i < arrayBuffer.byteLength; i += MAX_CHUNK) {
            dataChannel.send(arrayBuffer.slice(i, i + MAX_CHUNK));
        }

        // 3. Send End
        dataChannel.send('END');
        console.log('Direct file sent via P2P');
        alert('File Sent (Direct)!');
    };
});
