// ==UserScript==
// @name         Azota Crack v2
// @namespace    http://tampermonkey.net/
// @version      2.3
// @description  azota crack.
// @author       oibanoi874
// @match        https://azota.vn/*
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @require      https://ajax.googleapis.com/ajax/libs/jquery/3.6.0/jquery.min.js
// @require      https://ajax.googleapis.com/ajax/libs/jqueryui/1.13.2/jquery-ui.min.js
// @run-at       document-end
// ==/UserScript==

(function() {
    'use strict';

    // --- CẤU HÌNH API & KEY ---
    const DEFAULT_API_KEY = 'AIzaSyDChO_PJ-R2oDdQqQ_QTxw6AGQIX-3Asc4'; // <-- THAY THẾ KEY MẶC ĐỊNH CỦA BẠN VÀO ĐÂY
    const API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
    const MAX_SCAN_CHARS = 30000;
    const LOCAL_STORAGE_KEY = 'azota_crack_gemini_api_key';

    let CURRENT_API_KEY = localStorage.getItem(LOCAL_STORAGE_KEY) || DEFAULT_API_KEY;

    // --- TRẠNG THÁI ---
    let allAzotaAnswers = null;
    let isProcessing = false;

    // --- CSS GIAO DIỆN & NÚT BẤM ---
    GM_addStyle(`
        /* Keyframes cho Spinner */
        @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
        }

        /* Nút Bấm Chính (One-Click Button) - Đã thu nhỏ còn 40px */
        #one-click-btn {
            position: fixed;
            bottom: 20px;
            right: 20px;
            width: 40px;
            height: 40px;
            background-color: #ffcc00;
            color: #1a1a1a;
            border-radius: 50%;
            border: 2px solid #1a1a1a;
            box-shadow: 0 0 10px rgba(255, 204, 0, 0.7);
            z-index: 10000;
            cursor: pointer;
            font-size: 12px;
            font-weight: bold;
            line-height: 36px;
            text-align: center;
            transition: background-color 0.3s, transform 0.2s;
            user-select: none;
        }
        #one-click-btn:hover {
            transform: scale(1.1);
        }

        /* API OK STATE (Xanh Lá) */
        #one-click-btn.api-ok {
            background-color: #00ff00;
            border-color: #00ff00;
            box-shadow: 0 0 10px rgba(0, 255, 0, 0.7);
            color: #1a1a1a;
        }

        /* LOADING STATE (Xoay) */
        #one-click-btn.loading {
            background-color: #333333;
            color: transparent;
            border-color: #00ffff;
            animation: spin 1s linear infinite;
        }
        #one-click-btn.loading::before {
            content: "";
            display: inline-block;
            width: 100%;
            height: 100%;
            background: linear-gradient(90deg, #00ffff, #00bbff);
            -webkit-mask: url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="55" height="55" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke-width="3" stroke="black"/></svg>') center/cover;
            mask: url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="55" height="55" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke-width="3" stroke="black"/></svg>') center/cover;
            position: absolute;
            top: 0;
            left: 0;
            border-radius: 50%;
            animation: spin 1s linear infinite reverse;
            opacity: 0.8;
        }

        /* ERROR STATE */
        #one-click-btn:disabled {
            background-color: #cc0000;
            color: #ffffff;
            cursor: not-allowed;
            border-color: #ff6666;
            animation: none;
            box-shadow: 0 0 10px rgba(255, 0, 0, 0.5);
        }

        /* CSS cho phần đáp án được chèn ngay sau tiêu đề câu hỏi */
        .ai-answer-appended {
            font-size: 14px;
            color: #008800; /* Màu xanh lá cây vừa phải */
            font-weight: bold;
            margin-left: 10px;
            padding: 2px 5px;
            background-color: rgba(0, 136, 0, 0.1);
            border-radius: 3px;
            display: inline-block;
            vertical-align: middle;
        }
    `);

    // --- LOGIC XÂY DỰNG GIAO DIỆN ---
    const htmlStructure = `
        <button id="one-click-btn" title="Click để giải đề và hiển thị đáp án. (Kiểm tra Console F12)">Loading...</button>
    `;

    $('body').append(htmlStructure);

    // Gán biến jQuery
    const $oneClickBtn = $('#one-click-btn');

    // --- HÀM CONSOLE LOG ---
    function consoleLog(type, message) {
        const timestamp = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        const logMessage = `[${timestamp}] ${message}`;

        if (type === 'error') {
            console.error(`[AZOTA CRACK ERROR]: ${logMessage}`);
        } else if (type === 'success') {
             console.info(`[AZOTA CRACK SUCCESS]: ${logMessage}`);
        } else {
            console.log(`[AZOTA CRACK LOG]: ${logMessage}`);
        }
    }


    // --- HÀM XỬ LÝ ĐÁP ÁN VÀ QUÉT TEXT ---

    function parseAnswers(text) {
        const answers = {};
        const regex = /câu\s*(\d+)\s*:\s*\*\*?([a-dA-D])\*\*?/gi;

        let match;
        while ((match = regex.exec(text)) !== null) {
            const questionNumber = parseInt(match[1]);
            const answerLetter = match[2].toUpperCase();
            if (questionNumber && ['A', 'B', 'C', 'D'].includes(answerLetter)) {
                answers[questionNumber] = answerLetter;
            }
        }
        return answers;
    }

    /**
     * Lấy Text Content sạch từ trang (Container Search + Body Fallback)
     */
    function getCleanTextContent() {
        const containerSelectors = [
            '#azota_form',
            '.exam-page-container',
            '.main-content',
            '.ant-spin-container',
            '.content-wrapper',
            '#q_list',
            '.azota-exam-content',
            '.exam-content-view',
            '.question-list-area',
            '.content_right'
        ];

        let $bestContainer = $();

        // 1. Tìm container chứa câu hỏi
        for (const selector of containerSelectors) {
            const $container = $(selector);
            if ($container.length > 0) {
                if ($container.text().includes('Câu') && ($container.find('.question-item, .question-standalone-label').length > 0 || $container.find('h3:contains("Câu")').length > 0)) {
                    $bestContainer = $container.first();
                    break;
                }
                if ($bestContainer.length === 0) {
                     $bestContainer = $container.first();
                }
            }
        }

        let fullText = '';

        if ($bestContainer.length > 0) {
            // --- Phương pháp 1: Clone và làm sạch trên Container tốt nhất ---
            const $tempClone = $bestContainer.clone();
            $tempClone.find('script, style, iframe, header, footer, .ai-answer-display, .action-area, .sidebar-area, .azota-header, .ant-layout-sider, .ant-menu, nav, .menu-footer-actions').remove();

            fullText = $tempClone.text();
            consoleLog('progress', `Phương pháp 1: Đã lấy văn bản từ container chính.`);

        } else {
            // --- Phương pháp 2 (Fallback): innerText của Body ---
            consoleLog('progress', 'Phương pháp 2 (Fallback): Đang quét toàn bộ Body InnerText...');

            const $bodyClone = $('body').clone();
            $bodyClone.find('script, style, iframe, header, footer, .azota-header, #one-click-btn, .ant-layout-sider, nav, .azota-overlay, .ant-modal-mask, .ant-modal-wrap').remove();

            fullText = $bodyClone.text();
        }

        // 3. Lấy innerText và làm sạch cuối cùng
        fullText = fullText.replace(/(\n\s*)+\n/g, '\n').trim();
        fullText = fullText.replace(/\s\s+/g, ' ');

        return fullText;
    }

    /**
     * Chèn đáp án AI vào ngay bên cạnh tiêu đề câu hỏi (Câu X)
     */
    function injectAnswerIntoHTML(qNum, answer) {

        // 1. Tìm thẻ tiêu đề câu hỏi (Câu X)
        const labelSelector = `.question-standalone-label, h3:contains("Câu")`;
        let $questionLabel = $(labelSelector).filter(function() {
            const text = $(this).text().trim();
            // Sử dụng regex chính xác hơn để tìm Câu [qNum]
            return new RegExp(`^\\s*Câu\\s*${qNum}(\\s*|\\n|:|$)`, 'i').test(text);
        }).first();

        if ($questionLabel.length === 0) {
             return;
        }

        // 2. Tạo phần tử đáp án mới
        const $answerElement = $(`<span class="ai-answer-appended">(Đ.Á: ${answer})</span>`);

        // 3. Kiểm tra xem đáp án đã được chèn chưa
        // Tìm kiếm phần tử .ai-answer-appended ngay sau tiêu đề câu hỏi.
        // Dùng .next() để kiểm tra phần tử liền kề.
        if ($questionLabel.next('.ai-answer-appended').length === 0) {

            // Chèn phần tử đáp án ngay sau tiêu đề câu hỏi.
            $questionLabel.after($answerElement);
            consoleLog('debug', `Đã chèn đáp án Câu ${qNum} bên cạnh tiêu đề.`);
        }
    }

    // --- LOGIC CHÍNH: ONE-CLICK SOLUTION ---

    $oneClickBtn.on('click', handleOneClickSolution);

    function setButtonState(state) {
        $oneClickBtn.removeClass('api-ok loading').prop('disabled', false);
        $oneClickBtn.text('');

        switch (state) {
            case 'CHECKING':
                $oneClickBtn.text('(W)').css('background-color', '#ffcc00').prop('disabled', true);
                break;
            case 'READY':
                $oneClickBtn.text('(OK)').addClass('api-ok').prop('disabled', false);
                break;
            case 'ERROR':
                $oneClickBtn.text('(X)').prop('disabled', true);
                break;
            case 'LOADING':
                $oneClickBtn.text('').addClass('loading').prop('disabled', true);
                break;
        }
    }

    /**
     * Hàm xử lý toàn bộ quy trình: Giải đề -> Hiển thị
     */
    function handleOneClickSolution() {
        if ($oneClickBtn.prop('disabled') && !$oneClickBtn.hasClass('loading')) {
             consoleLog('error', 'Key API chưa sẵn sàng. Vui lòng kiểm tra lại Key.');
             return;
        }
        if (isProcessing) {
            consoleLog('system', 'Tác vụ đang chạy. Vui lòng đợi.');
            return;
        }

        // 1. Khởi động trạng thái
        isProcessing = true;
        setButtonState('LOADING');
        consoleLog('system', 'Bắt đầu Giải đề và Hiển thị đáp án...');

        // 2. Lấy Text Content và kiểm tra giới hạn
        let fullTextContent = getCleanTextContent();
        const originalLength = fullTextContent.length;

        if (originalLength === 0) {
            consoleLog('error', '❌ LỖI CRITICAL: Không thể trích xuất nội dung bài thi khả dụng. Vui lòng tải lại trang.');
            isProcessing = false;
            setButtonState('READY');
            return;
        }

        if (originalLength > MAX_SCAN_CHARS) {
            consoleLog('progress', `Văn bản quá dài (${originalLength} ký tự). Cắt thành ${MAX_SCAN_CHARS} ký tự.`);
            fullTextContent = fullTextContent.substring(0, MAX_SCAN_CHARS) + '\n\n';
        } else {
             consoleLog('progress', `Đã lấy ${originalLength} ký tự Text Content. Không cần cắt.`);
        }

        // 3. Gửi API để lấy tất cả đáp án (Answers)
        const systemInstructionForAnswers = `Bạn là một trợ lý giải quyết bài tập trắc nghiệm Azota. Bạn sẽ nhận được **VĂN BẢN (TEXT CONTENT)** của trang bài thi. Nhiệm vụ của bạn là trích xuất các câu hỏi và trả lời. Vui lòng **chỉ** trả về danh sách đáp án theo **đúng định dạng** Câu X: **[Đáp án] **, ví dụ: "Câu 1: **C**\nCâu 2: **A**\nCâu 3: **D**". Tuyệt đối không giải thích, không thêm bất kỳ văn bản nào khác.`;
        consoleLog('progress', 'Đang gửi Text Content đến AI để giải đề...');

        GM_xmlhttpRequest({
            method: 'POST',
            url: `${API_URL}?key=${CURRENT_API_KEY}`,
            headers: { 'Content-Type': 'application/json' },
            data: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: systemInstructionForAnswers + "\n\n--- VĂN BẢN BÀI THI ĐÃ QUÉT ---\n" + fullTextContent }] }] }),
            timeout: 60000,
            onload: function(response) {
                isProcessing = false;

                if (response.status !== 200) {
                     consoleLog('error', `LỖI API (HTTP ${response.status}). Key có thể không hợp lệ hoặc hết hạn.`);
                     setButtonState('ERROR');
                     return;
                }

                try {
                    const data = JSON.parse(response.responseText);
                    let rawAiResponse = (data.candidates && data.candidates[0] && data.candidates[0].content) ? data.candidates[0].content.parts[0].text : '';

                    if (data.error) {
                        consoleLog('error', `LỖI API TRẢ VỀ: ${data.error.message || 'Không rõ'}`);
                        setButtonState('ERROR');
                        return;
                    }

                    // 4. Phân tích và Hiển thị đáp án
                    allAzotaAnswers = parseAnswers(rawAiResponse);
                    const initialKeys = Object.keys(allAzotaAnswers);

                    if (initialKeys.length === 0) {
                        consoleLog('error', `AI không trả về đáp án hợp lệ theo định dạng yêu cầu. Phản hồi thô: ${rawAiResponse.substring(0, 100)}...`);
                        setButtonState('READY');
                        return;
                    }

                    consoleLog('progress', `Đã tìm thấy ${initialKeys.length} đáp án. Bắt đầu chèn vào HTML...`);

                    const sortedQNums = initialKeys.map(Number).sort((a, b) => a - b);

                    sortedQNums.forEach(qNum => {
                        injectAnswerIntoHTML(qNum, allAzotaAnswers[qNum]);
                    });

                    consoleLog('success', 'Hoàn thành giải đề và hiển thị đáp án.');
                    setButtonState('READY');

                } catch (e) {
                    consoleLog('error', `LỖI PHÂN TÍCH DỮ LIỆU: ${e.message}`);
                    setButtonState('ERROR');
                }
            },
            onerror: function() {
                isProcessing = false;
                consoleLog('error', `LỖI KẾT NỐI MẠNG (NETWORK ERROR).`);
                setButtonState('ERROR');
            },
            ontimeout: function() {
                 isProcessing = false;
                 consoleLog('error', `LỖI KẾT NỐI: API giải đề bị Timeout (60s).`);
                 setButtonState('ERROR');
            }
        });
    }

    // --- LOGIC KIỂM TRA KEY API KHI KHỞI TẠO ---

    function checkApiConnection(key, callback) {
        GM_xmlhttpRequest({
            method: 'POST',
            url: `${API_URL}?key=${key}`,
            headers: { 'Content-Type': 'application/json' },
            data: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Say "API OK" in Vietnamese. Do not explain.' }] }] }),
            timeout: 15000,
            onload: function(response) {
                if (response.status === 200) {
                    try {
                        const data = JSON.parse(response.responseText);
                        if (data && data.error && data.error.message.includes('API key not valid')) {
                            callback(false, 'Key not valid');
                            return;
                        }
                        callback(true, 'OK');
                    } catch (e) {
                        if (response.responseText.includes('API OK')) {
                            callback(true, 'OK (Non-JSON)');
                            return;
                        }
                        callback(false, `Parse Error: ${e.message}`);
                    }
                } else {
                    callback(false, `HTTP Error: ${response.status} ${response.statusText}`);
                }
            },
            onerror: function() {
                callback(false, `Network Error (có thể do VPN/Firewall)`);
            }
        });
    }

    function initialApiCheck() {
        setButtonState('CHECKING');
        consoleLog('system', `Đang kiểm tra Key API...`);

        checkApiConnection(CURRENT_API_KEY, function(isValid, reason) {
            if (isValid) {
                setButtonState('READY');
                consoleLog('success', 'Kết nối Gemini API thành công. Sẵn sàng hoạt động (Nút OK).');
            } else {
                 setButtonState('ERROR');
                 consoleLog('error', `***LỖI KẾT NỐI:*** Chi tiết: ${reason}. Vui lòng kiểm tra lại Key API trong script.`);
            }
        });
    }

    // --- KHỞI TẠO ---
    initialApiCheck();
})();