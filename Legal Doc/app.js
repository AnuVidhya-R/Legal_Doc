(() => {
    const fileInput = document.getElementById('fileInput');
    const analyzeBtn = document.getElementById('analyzeBtn');
    const originalTextEl = document.getElementById('originalText');
    const simplifiedBlock = document.getElementById('simplifiedBlock');
    const clausesBlock = document.getElementById('clausesBlock');
    const summaryBlock = document.getElementById('summaryBlock');
    const simplifiedTextEl = document.getElementById('simplifiedText');
    const downloadSimplifiedBtn = document.getElementById('downloadSimplified');
    const clausesList = document.getElementById('clausesList');
    const summaryText = document.getElementById('summaryText');

    const optSimplify = document.getElementById('optSimplify');
    const optClauses = document.getElementById('optClauses');
    const optSummary = document.getElementById('optSummary');
    const apiKeyInput = document.getElementById('apiKey');

    // Chatbot elements
    const toggleChatbot = document.getElementById('toggleChatbot');
    const chatbot = document.getElementById('chatbot');
    const chatMessages = document.getElementById('chatMessages');
    const chatInput = document.getElementById('chatInput');
    const sendMessage = document.getElementById('sendMessage');
    const chatSuggestions = document.getElementById('chatSuggestions');
    const typingIndicator = document.getElementById('typingIndicator');
    const clearChatBtn = document.getElementById('clearChat');
    const useAI = document.getElementById('useAI');
    const reduceMotion = document.getElementById('reduceMotion');

    let loadedText = '';
    let currentFile = null;
    let parsePromise = null;

    fileInput.addEventListener('change', async () => {
        resetResults();
        const file = fileInput.files && fileInput.files[0];
        if (!file) {
            analyzeBtn.disabled = true;
            return;
        }

        try {
            currentFile = file;
            analyzeBtn.disabled = false; // allow user to click Analyze immediately
            originalTextEl.value = 'Loading text from file... Please wait.';
            parsePromise = readFileAsText(file)
                .then(text => {
                    loadedText = normalizeWhitespace(text);
                    originalTextEl.value = loadedText;
                    analyzeBtn.disabled = loadedText.trim().length === 0;
                });
            await parsePromise; // also await here so normal flow still works
        } catch (err) {
            console.error(err);
            alert(`Failed to read file: ${err.message || err}. Ensure it is a valid TXT, DOCX, or PDF.`);
            // Keep Analyze enabled so user can trigger parsing from the button
            analyzeBtn.disabled = false;
            originalTextEl.value = 'Could not auto-load. Click Analyze to try again.';
        }
    });

    analyzeBtn.addEventListener('click', async () => {
        analyzeBtn.disabled = true;
        const prevLabel = analyzeBtn.textContent;
        analyzeBtn.textContent = 'Analyzing...';
        try {
            if (!loadedText || !loadedText.trim()) {
                if (!parsePromise && currentFile) {
                    originalTextEl.value = 'Loading text from file... Please wait.';
                    parsePromise = readFileAsText(currentFile)
                        .then(text => {
                            loadedText = normalizeWhitespace(text);
                            originalTextEl.value = loadedText;
                        })
                        .catch(err => {
                            console.error(err);
                            alert(`Failed to read file: ${err.message || err}.`);
                        });
                }
                if (parsePromise) {
                    await parsePromise;
                }
            }
            if (!loadedText || !loadedText.trim()) {
                alert('No text loaded from the file. If this is a scanned PDF, text may be unavailable.');
                return;
            }
            await runAnalysis(loadedText);
        } finally {
            analyzeBtn.textContent = prevLabel;
            analyzeBtn.disabled = false;
        }
    });

    downloadSimplifiedBtn.addEventListener('click', () => {
        const blob = new Blob([simplifiedTextEl.value], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'simplified.txt';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    });

    function resetResults() {
        simplifiedBlock.hidden = true;
        clausesBlock.hidden = true;
        summaryBlock.hidden = true;
        simplifiedTextEl.value = '';
        clausesList.innerHTML = '';
        summaryText.textContent = '';
        downloadSimplifiedBtn.disabled = true;
    }

    async function readFileAsText(file) {
        const ext = file.name.split('.').pop().toLowerCase();
        if (ext === 'txt') {
            return await file.text();
        }
        if (ext === 'docx') {
            const arrayBuffer = await file.arrayBuffer();
            const result = await window.mammoth.extractRawText({ arrayBuffer });
            return result.value || '';
        }
        if (ext === 'pdf') {
            return await extractTextFromPdf(file);
        }
        if (['png','jpg','jpeg','webp','bmp'].includes(ext)) {
            return await extractTextFromImage(file);
        }
        throw new Error('Unsupported file type');
    }

    async function extractTextFromPdf(file) {
        const arrayBuffer = await file.arrayBuffer();
        const lib = window.pdfjsLib || window['pdfjs-dist/build/pdf'];
        if (!lib) throw new Error('PDF.js library not loaded. If opening via file://, run from a local server.');
        // Match worker to version used above
        lib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';
        try {
            const pdf = await lib.getDocument({ data: arrayBuffer }).promise;
            let textContent = '';
            for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const content = await page.getTextContent();
                const strings = content.items.map(item => item.str);
                textContent += strings.join(' ') + '\n';
            }
            return textContent;
        } catch (e) {
            throw new Error('PDF parsing failed. If you opened index.html directly, start a local server and reload.');
        }
    }

    function normalizeWhitespace(text) {
        return text
            .replace(/\r\n|\r/g, '\n')
            .replace(/\t/g, ' ')
            .replace(/\u00A0/g, ' ')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }

    async function extractTextFromImage(file) {
        if (!window.Tesseract) {
            throw new Error('OCR library not loaded');
        }
        const url = URL.createObjectURL(file);
        try {
            const { data } = await window.Tesseract.recognize(url, 'eng', {
                logger: () => {},
            });
            return data && data.text ? data.text : '';
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    async function runAnalysis(text) {
        resetResults();
        const sentences = splitIntoSentences(text);
        const tokens = tokenize(text);

        if (optSimplify.checked) {
            try {
                const apiKey = apiKeyInput.value.trim();
                const method = apiKey ? 'AI-powered' : 'rule-based';
                simplifiedTextEl.value = `Simplifying text using ${method} method... Please wait.`;
                simplifiedBlock.hidden = false;
                
                const simplified = await simplifyText(sentences);
                simplifiedTextEl.value = simplified;
                downloadSimplifiedBtn.disabled = simplified.trim().length === 0;
            } catch (error) {
                console.error('Simplification error:', error);
                let errorMessage = 'Error during simplification. ';
                if (error.message.includes('API request failed')) {
                    errorMessage += 'API request failed. Please check your API key or try again later.';
                } else if (error.message.includes('Free API request failed')) {
                    errorMessage += 'Free API is temporarily unavailable. Using basic rule-based simplification instead.';
                } else {
                    errorMessage += 'Please try again.';
                }
                simplifiedTextEl.value = errorMessage;
                simplifiedBlock.hidden = false;
                downloadSimplifiedBtn.disabled = true;
            }
        }

        if (optClauses.checked) {
            const clauses = extractClauses(text);
            clausesList.innerHTML = '';
            clauses.slice(0, 30).forEach(c => {
                const li = document.createElement('li');
                li.textContent = c;
                clausesList.appendChild(li);
            });
            clausesBlock.hidden = clauses.length === 0;
        }

        if (optSummary.checked) {
            const summary = summarize(sentences, tokens);
            summaryText.textContent = summary;
            summaryBlock.hidden = summary.trim().length === 0;
        }
    }

    function splitIntoSentences(text) {
        const sents = text
            .split(/(?<=[.!?])\s+(?=[A-Z\u00C0-\u017F\d\(])/)
            .map(s => s.trim())
            .filter(Boolean);
        return sents;
    }

    function tokenize(text) {
        return text.toLowerCase().match(/[a-z\u00C0-\u017F]+/g) || [];
    }

    async function simplifyText(sentences) {
        const text = sentences.join(' ');
        
        // Try to use AI API for better simplification
        try {
            return await simplifyWithAI(text);
        } catch (error) {
            console.warn('AI simplification failed, falling back to basic rules:', error);
            return simplifyWithBasicRules(sentences);
        }
    }

    async function simplifyWithAI(text) {
        const apiKey = apiKeyInput.value.trim();
        
        if (apiKey) {
            // Use OpenAI API with user's key
            return await simplifyWithOpenAI(text, apiKey);
        } else {
            // Use free alternative API
            return await simplifyWithFreeAPI(text);
        }
    }

    async function simplifyWithOpenAI(text, apiKey) {
        const response = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: 'gpt-3.5-turbo',
                messages: [{
                    role: 'system',
                    content: 'You are a legal document simplifier. Rewrite the following legal text in plain, simple English that a regular person can understand. Keep all important legal concepts but use everyday language. Maintain the original meaning and structure.'
                }, {
                    role: 'user',
                    content: text
                }],
                max_tokens: 2000,
                temperature: 0.3
            })
        });

        if (!response.ok) {
            throw new Error(`OpenAI API request failed: ${response.status}`);
        }

        const data = await response.json();
        return data.choices[0].message.content;
    }

    async function simplifyWithFreeAPI(text) {
        // Using a free text simplification service
        try {
            const response = await fetch('https://api.textsimplifier.com/simplify', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    text: text.substring(0, 2000), // Limit text length
                    level: 'simple'
                })
            });

            if (!response.ok) {
                throw new Error(`Free API request failed: ${response.status}`);
            }

            const data = await response.json();
            
            if (data.simplified_text) {
                return data.simplified_text;
            }
            
            throw new Error('No simplified text received from API');
        } catch (error) {
            // Fallback to a different approach - use a simple text processing service
            console.warn('Primary free API failed, trying alternative:', error);
            
            // For now, we'll fall back to basic rules since free APIs are unreliable
            throw new Error('Free API temporarily unavailable. Using basic rule-based simplification.');
        }
    }

    function simplifyWithBasicRules(sentences) {
        const replacements = [
            [/hereby/gi, ''],
            [/herein/gi, 'in this document'],
            [/hereinafter/gi, 'later in this document'],
            [/thereof/gi, 'of that'],
            [/therein/gi, 'in that'],
            [/pursuant to/gi, 'under'],
            [/in accordance with/gi, 'following'],
            [/prior to/gi, 'before'],
            [/subsequent to/gi, 'after'],
            [/commence/gi, 'start'],
            [/terminate/gi, 'end'],
            [/utilize/gi, 'use'],
            [/remuneration/gi, 'payment'],
            [/notwithstanding/gi, 'despite'],
            [/without limitation/gi, 'including but not limited to'],
            [/mutatis mutandis/gi, 'with necessary changes'],
            [/aforementioned/gi, 'mentioned above'],
            [/shall/gi, 'must'],
            [/witnesseth/gi, ''],
            [/best efforts/gi, 'reasonable efforts'],
            [/in the event that/gi, 'if'],
            [/for the purpose of/gi, 'to'],
            [/with respect to/gi, 'regarding'],
            [/in connection with/gi, 'related to'],
            [/subject to/gi, 'depending on'],
            [/as set forth in/gi, 'as described in'],
            [/in lieu of/gi, 'instead of'],
            [/by virtue of/gi, 'because of'],
            [/insofar as/gi, 'to the extent that'],
            [/whereas/gi, 'while'],
            [/provided that/gi, 'as long as'],
            [/unless otherwise/gi, 'except if'],
            [/in the absence of/gi, 'without'],
            [/for the avoidance of doubt/gi, 'to be clear'],
            [/it is hereby/gi, ''],
            [/the parties hereto/gi, 'the parties'],
            [/this agreement/gi, 'this contract'],
            [/the undersigned/gi, 'the person signing'],
        ];

        const simplified = sentences.map(sentence => {
            let simplifiedSentence = sentence;
            
            // Apply replacements
            replacements.forEach(([pattern, replacement]) => {
                simplifiedSentence = simplifiedSentence.replace(pattern, replacement);
            });
            
            // Break very long sentences
            if (simplifiedSentence.length > 150 && /,/.test(simplifiedSentence)) {
                const parts = simplifiedSentence.split(/(?<=[,;])\s+/);
                if (parts.length > 2) {
                    simplifiedSentence = parts.slice(0, 2).join('. ') + '. ' + parts.slice(2).join(' ');
                }
            }
            
            // Clean up spacing and punctuation
            simplifiedSentence = simplifiedSentence
                .replace(/\s{2,}/g, ' ')
                .replace(/\s+([.,;:])/g, '$1')
                .replace(/\s+\./g, '.')
                .trim();
                
            return simplifiedSentence;
        }).filter(sentence => sentence.length > 0).join(' ');

        return simplified;
    }

    function extractClauses(text) {
        const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
        const clauseKeywords = [
            'termination', 'confidential', 'confidentiality', 'liability', 'indemn', 'governing law', 'jurisdiction',
            'force majeure', 'payment', 'fees', 'warranty', 'intellectual property', 'ip', 'assignment', 'non-compete',
            'noncompete', 'non-disclosure', 'nondisclosure', 'arbitration', 'dispute', 'privacy', 'data', 'compliance',
        ];
        const results = [];
        let buffer = '';
        for (const line of lines) {
            buffer += (buffer ? ' ' : '') + line;
            if (/[.;:]$/.test(line) || buffer.length > 300) {
                const low = buffer.toLowerCase();
                if (clauseKeywords.some(k => low.includes(k))) {
                    results.push(buffer);
                }
                buffer = '';
            }
        }
        if (buffer) {
            const low = buffer.toLowerCase();
            if (clauseKeywords.some(k => low.includes(k))) results.push(buffer);
        }
        return results;
    }

    function summarize(sentences, tokens) {
        if (sentences.length === 0) return '';
        // Compute simple TF scores
        const stop = new Set(['the','and','a','of','to','in','for','on','with','is','are','be','by','or','an','as','that','this','it','at','from','shall','must']);
        const freq = new Map();
        tokens.forEach(t => { if (!stop.has(t) && t.length > 2) freq.set(t, (freq.get(t) || 0) + 1); });
        const scoreSentence = (s) => {
            const toks = tokenize(s);
            return toks.reduce((sum, t) => sum + (freq.get(t) || 0), 0) / Math.max(8, s.length);
        };
        const ranked = sentences
            .map((s, i) => ({ i, s, score: scoreSentence(s) + (i === 0 ? 0.2 : 0) }))
            .sort((a, b) => b.score - a.score)
            .slice(0, Math.max(2, Math.floor(sentences.length * 0.15)))
            .sort((a, b) => a.i - b.i)
            .map(x => x.s);
        return ranked.join(' ');
    }

    // Chatbot functionality
    let isChatbotOpen = false;
    let chatHistory = [];

    // Initialize chatbot
    function initChatbot() {
        addSystemMessage("Hello! I'm your Legal Assistant. I can help you understand your legal documents, explain legal terms, or guide you through using this tool. What would you like to know?");
        renderSuggestions();
        // Apply system preference for reduced motion
        try {
            const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            if (prefersReduced) {
                document.documentElement.classList.add('reduce-motion');
                if (reduceMotion) reduceMotion.checked = true;
            }
        } catch {}
    }

    // Toggle chatbot visibility
    toggleChatbot.addEventListener('click', () => {
        isChatbotOpen = !isChatbotOpen;
        chatbot.classList.toggle('hidden', !isChatbotOpen);
        toggleChatbot.textContent = isChatbotOpen ? '💬' : '💬';
        
        if (isChatbotOpen) {
            chatInput.focus();
        }
    });

    // Clear chat
    clearChatBtn.addEventListener('click', () => {
        chatMessages.innerHTML = '';
        chatHistory = [];
        addSystemMessage('Chat cleared. How can I help you next?');
        renderSuggestions();
    });

    // Send message on button click
    sendMessage.addEventListener('click', () => {
        const message = chatInput.value.trim();
        if (message) {
            sendChatMessage(message);
        }
    });

    // Send message on Enter key
    chatInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            const message = chatInput.value.trim();
            if (message) {
                sendChatMessage(message);
            }
        }
    });

    // Send chat message
    function sendChatMessage(message) {
        addUserMessage(message);
        chatInput.value = '';
        sendMessage.disabled = true;
        showTyping(true);
        
        const aiEnabled = useAI && useAI.checked && apiKeyInput.value.trim();
        if (aiEnabled) {
            generateAIResponse(message)
                .then(streamed => {
                    addBotMessage(streamed);
                })
                .catch(() => {
                    addBotMessage(generateBotResponse(message));
                })
                .finally(() => {
                    sendMessage.disabled = false;
                    showTyping(false);
                    chatInput.focus();
                });
        } else {
            setTimeout(() => {
                const response = generateBotResponse(message);
                addBotMessage(response);
                sendMessage.disabled = false;
                showTyping(false);
                chatInput.focus();
            }, 600 + Math.random() * 600);
        }
    }

    // Add user message to chat
    function addUserMessage(message) {
        const messageEl = document.createElement('div');
        messageEl.className = 'message user';
        messageEl.textContent = message;
        chatMessages.appendChild(messageEl);
        chatHistory.push({ type: 'user', content: message });
        scrollToBottom();
    }

    // Add bot message to chat
    function addBotMessage(message) {
        const messageEl = document.createElement('div');
        messageEl.className = 'message bot';
        messageEl.textContent = message;
        chatMessages.appendChild(messageEl);
        chatHistory.push({ type: 'bot', content: message });
        scrollToBottom();
    }

    // Add system message to chat
    function addSystemMessage(message) {
        const messageEl = document.createElement('div');
        messageEl.className = 'message system';
        messageEl.textContent = message;
        chatMessages.appendChild(messageEl);
        scrollToBottom();
    }

    // Scroll chat to bottom
    function scrollToBottom() {
        // Only auto-scroll if user is near bottom
        const threshold = 60; // px
        const distanceFromBottom = chatMessages.scrollHeight - (chatMessages.scrollTop + chatMessages.clientHeight);
        if (distanceFromBottom < threshold) {
            chatMessages.scrollTop = chatMessages.scrollHeight;
        }
    }

    // Generate bot response based on user input
    function generateBotResponse(userMessage) {
        const message = userMessage.toLowerCase();
        
        // Document-related questions
        if (message.includes('document') || message.includes('file')) {
            if (loadedText && loadedText.trim()) {
                return "I can see you have a document loaded. I can help you understand specific parts of it, explain legal terms, or answer questions about the content. What would you like to know about your document?";
            } else {
                return "I don't see any document loaded yet. Please upload a legal document first, then I can help you understand it better.";
            }
        }

        // Simplification questions
        if (message.includes('simplif') || message.includes('plain english') || message.includes('understand')) {
            return "I can help simplify legal language! The tool offers two methods:\n\n1. **AI-powered simplification** (with API key): Uses advanced AI for natural, readable text\n2. **Rule-based simplification** (no API key needed): Uses pattern matching to replace legal terms\n\nUpload a document and try the 'Simplify language' option to see the difference!";
        }

        // Legal terms
        if (message.includes('hereby') || message.includes('herein') || message.includes('pursuant') || message.includes('notwithstanding')) {
            return "These are common legal terms:\n\n• **Hereby** - Can usually be removed\n• **Herein** - 'in this document'\n• **Pursuant to** - 'under' or 'following'\n• **Notwithstanding** - 'despite'\n• **Shall** - 'must'\n• **Thereof** - 'of that'\n\nWould you like me to explain any other legal terms?";
        }

        // How to use the tool
        if (message.includes('how to') || message.includes('help') || message.includes('use')) {
            return "Here's how to use this Legal Document Analyzer:\n\n1. **Upload** a document (TXT, DOCX, PDF, or image)\n2. **Choose options**: Simplify language, extract clauses, or summarize\n3. **Add API key** (optional) for better AI-powered simplification\n4. **Click Analyze** to process your document\n5. **Download** the simplified text if needed\n\nI'm here to help with any questions!";
        }

        // API key questions
        if (message.includes('api') || message.includes('key') || message.includes('openai')) {
            return "For AI-powered simplification, you need an OpenAI API key:\n\n1. Go to https://platform.openai.com/api-keys\n2. Create a free account\n3. Generate an API key\n4. Enter it in the 'API Key' field\n\nWithout an API key, the tool uses rule-based simplification which is still quite good!";
        }

        // Clauses and summary
        if (message.includes('clause') || message.includes('summary') || message.includes('extract')) {
            return "The tool can extract key clauses and create summaries:\n\n• **Key Clauses**: Identifies important sections like termination, liability, payment terms\n• **Summary**: Creates a concise overview of the document\n\nMake sure to check the 'Extract clauses' and 'Summarize' options when analyzing your document!";
        }

        // File format questions
        if (message.includes('format') || message.includes('file type') || message.includes('support')) {
            return "Supported file formats:\n\n• **TXT** - Plain text files\n• **DOCX** - Microsoft Word documents\n• **PDF** - PDF documents\n• **Images** - PNG, JPG, JPEG, WEBP, BMP (with OCR)\n\nJust drag and drop or click to select your file!";
        }

        // Privacy questions
        if (message.includes('privacy') || message.includes('secure') || message.includes('data')) {
            return "Your privacy is protected:\n\n• All processing happens in your browser\n• No data leaves your device (except for AI API calls if you provide a key)\n• Your documents are not stored anywhere\n• Only you can see your content\n\nThis is a client-side application for maximum privacy!";
        }

        // General legal help
        if (message.includes('legal') || message.includes('law') || message.includes('contract')) {
            return "I can help with legal document analysis, but remember:\n\n• I'm not a lawyer and can't provide legal advice\n• I can help explain terms and simplify language\n• For legal advice, consult a qualified attorney\n• I can help you understand what your documents say in plain English\n\nWhat specific legal terms or concepts would you like me to explain?";
        }

        // Default responses
        const defaultResponses = [
            "I'm here to help with your legal documents! Try asking about simplification, legal terms, or how to use this tool.",
            "I can help explain legal terms, guide you through the tool, or answer questions about your uploaded document.",
            "What would you like to know? I can help with document analysis, legal terminology, or tool usage.",
            "I'm your Legal Assistant! Ask me about simplification, clauses, summaries, or any legal terms you don't understand."
        ];
        
        return defaultResponses[Math.floor(Math.random() * defaultResponses.length)];
    }

    function showTyping(isTyping) {
        typingIndicator.classList.toggle('hidden', !isTyping);
        if (isTyping) scrollToBottom();
    }

    function renderSuggestions() {
        const hasDoc = !!(loadedText && loadedText.trim());
        const suggestions = hasDoc ? [
            'What does the termination clause mean?',
            'Summarize the main points.',
            'Explain the payment terms in simple English.',
            'Are there any confidentiality obligations?'
        ] : [
            'How do I upload a document?',
            'What file types are supported?',
            'How do I use AI-powered simplification?',
            'How does clause extraction work?'
        ];
        chatSuggestions.innerHTML = '';
        suggestions.forEach(text => {
            const chip = document.createElement('button');
            chip.className = 'suggestion-chip';
            chip.textContent = text;
            chip.addEventListener('click', () => {
                sendChatMessage(text);
            });
            chatSuggestions.appendChild(chip);
        });
    }

    async function generateAIResponse(userMessage) {
        // Build prompt with limited context
        const context = (loadedText || '').slice(0, 2500);
        const prompt = `You are a helpful legal assistant. Answer briefly and clearly. If the user asks about the uploaded document, use this context when relevant. If you don't know, say you don't know.\n\nContext:\n${context}\n\nUser: ${userMessage}\nAssistant:`;
        try {
            const apiKey = apiKeyInput.value.trim();
            const res = await fetch('https://api.openai.com/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model: 'gpt-3.5-turbo',
                    messages: [
                        { role: 'system', content: 'You are a concise legal assistant. Keep answers under 120 words, use plain English, and avoid legal advice.' },
                        { role: 'user', content: prompt }
                    ],
                    temperature: 0.3,
                    max_tokens: 220
                })
            });
            if (!res.ok) throw new Error('AI request failed');
            const data = await res.json();
            const full = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || 'Sorry, I could not generate a response.';
            // Simulate streaming: reveal text gradually
            return await simulateStreaming(full);
        } catch (e) {
            return 'AI is unavailable right now. Falling back to built-in help.';
        }
    }

    function simulateStreaming(fullText) {
        return new Promise(resolve => {
            let out = '';
            const words = fullText.split(/(\s+)/);
            const interval = setInterval(() => {
                if (!words.length) {
                    clearInterval(interval);
                    resolve(out.trim());
                    return;
                }
                out += words.shift();
                // Update a temporary typing message element
                updateStreamingMessage(out);
            }, 35);
        });
    }

    function updateStreamingMessage(currentText) {
        // Ensure last bot message is the streaming one; if not, create it
        let last = chatMessages.lastElementChild;
        if (!(last && last.classList && last.classList.contains('bot') && last.dataset.streaming === 'true')) {
            last = document.createElement('div');
            last.className = 'message bot';
            last.dataset.streaming = 'true';
            last.textContent = '';
            chatMessages.appendChild(last);
        }
        last.textContent = currentText;
        scrollToBottom();
    }

    // Initialize chatbot when page loads
    initChatbot();

    // Reduce motion toggle
    if (reduceMotion) {
        reduceMotion.addEventListener('change', () => {
            document.documentElement.classList.toggle('reduce-motion', reduceMotion.checked);
        });
    }
})();


