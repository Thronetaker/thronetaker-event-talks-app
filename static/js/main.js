// BigQuery Release Pulse Frontend Logic

document.addEventListener('DOMContentLoaded', () => {
    // State management
    let state = {
        updates: [],
        filteredUpdates: [],
        currentFilter: 'all',
        searchQuery: '',
        activeTweet: {
            text: '',
            date: '',
            type: '',
            link: ''
        }
    };

    // DOM Elements
    const btnRefresh = document.getElementById('btn-refresh');
    const iconRefresh = document.getElementById('icon-refresh');
    const iconSpinner = document.getElementById('icon-spinner');
    const syncTimestamp = document.getElementById('sync-timestamp');
    const syncDot = document.getElementById('sync-dot');
    
    // Stats elements
    const countTotal = document.getElementById('total-count');
    const countFeature = document.getElementById('feature-count');
    const countChange = document.getElementById('change-count');
    const countIssue = document.getElementById('issue-count');
    
    // Search and filters
    const searchInput = document.getElementById('search-input');
    const searchClear = document.getElementById('search-clear');
    const filterPills = document.querySelectorAll('.filter-pill');
    
    // Content containers
    const skeletonLoader = document.getElementById('skeleton-loader');
    const emptyState = document.getElementById('empty-state');
    const notesGrid = document.getElementById('notes-grid');
    const fallbackWarning = document.getElementById('fallback-warning');
    const warningText = document.getElementById('warning-text');
    
    // Modal elements
    const tweetModal = document.getElementById('tweet-modal');
    const tweetTextarea = document.getElementById('tweet-textarea');
    const tweetCharCount = document.getElementById('tweet-char-count');
    const tweetCharProgress = document.getElementById('tweet-char-progress');
    const tweetLengthWarning = document.getElementById('tweet-length-warning');
    const btnCloseModal = document.getElementById('btn-close-modal');
    const btnCopyTweet = document.getElementById('btn-copy-tweet');
    const btnPostTweet = document.getElementById('btn-post-tweet');
    
    // Toast element
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toast-message');

    // ----------------------------------------------------
    // API & Data Fetching
    // ----------------------------------------------------
    
    async function fetchReleases(forceRefresh = false) {
        setLoadingState(true);
        fallbackWarning.classList.add('hidden');
        
        try {
            const url = `/api/releases${forceRefresh ? '?refresh=true' : ''}`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const result = await response.json();
            
            if (result.status === 'success') {
                state.updates = result.updates;
                
                // Show warning banner if backend returned a warning (fallback to cache)
                if (result.warning) {
                    showWarning(result.warning);
                }
                
                updateSyncTimestamp(result.timestamp, result.source);
                updateStats();
                applyFiltersAndSearch();
            } else {
                throw new Error(result.message || 'Failed to fetch release notes.');
            }
        } catch (error) {
            console.error('Fetch error:', error);
            showWarning(`Failed to load release notes: ${error.message}. Try clicking refresh.`);
            
            // Set empty state if we have no updates at all
            if (state.updates.length === 0) {
                showEmptyState(true);
            }
        } finally {
            setLoadingState(false);
        }
    }

    // ----------------------------------------------------
    // Helper UI Controllers
    // ----------------------------------------------------

    function setLoadingState(isLoading) {
        if (isLoading) {
            skeletonLoader.classList.remove('hidden');
            notesGrid.classList.add('hidden');
            emptyState.classList.add('hidden');
            
            // Disable button, start spinner
            btnRefresh.disabled = true;
            iconRefresh.classList.add('hidden');
            iconSpinner.classList.remove('hidden');
        } else {
            skeletonLoader.classList.add('hidden');
            
            // Enable button, stop spinner
            btnRefresh.disabled = false;
            iconRefresh.classList.remove('hidden');
            iconSpinner.classList.add('hidden');
        }
    }

    function showWarning(message) {
        warningText.textContent = message;
        fallbackWarning.classList.remove('hidden');
    }

    function showEmptyState(show) {
        if (show) {
            notesGrid.classList.add('hidden');
            emptyState.classList.remove('hidden');
        } else {
            notesGrid.classList.remove('hidden');
            emptyState.classList.add('hidden');
        }
    }

    function updateSyncTimestamp(isoString, source) {
        try {
            const date = new Date(isoString);
            const formattedDate = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + 
                                  ' ' + date.toLocaleDateString([], { month: 'short', day: 'numeric' });
            
            if (source === 'live') {
                syncTimestamp.textContent = `Synced: Just now (${formattedDate})`;
                syncDot.className = 'sync-status-dot';
            } else {
                syncTimestamp.textContent = `Cached: ${formattedDate}`;
                syncDot.className = 'sync-status-dot stale';
            }
        } catch (e) {
            syncTimestamp.textContent = 'Last sync timestamp error';
        }
    }

    function updateStats() {
        const counts = {
            total: state.updates.length,
            feature: 0,
            change: 0,
            issue: 0
        };

        state.updates.forEach(up => {
            const type = up.type.toLowerCase();
            if (type === 'feature') counts.feature++;
            else if (type === 'change') counts.change++;
            else if (type === 'issue') counts.issue++;
        });

        countTotal.textContent = counts.total;
        countFeature.textContent = counts.feature;
        countChange.textContent = counts.change;
        countIssue.textContent = counts.issue;
    }

    // ----------------------------------------------------
    // Filtering & Rendering
    // ----------------------------------------------------

    function applyFiltersAndSearch() {
        state.filteredUpdates = state.updates.filter(item => {
            // 1. Filter by category
            const categoryMatch = state.currentFilter === 'all' || 
                                  item.type.toLowerCase() === state.currentFilter;
            
            // 2. Filter by search query
            const query = state.searchQuery.toLowerCase();
            const searchMatch = !query || 
                                item.type.toLowerCase().includes(query) || 
                                item.date.toLowerCase().includes(query) || 
                                item.text.toLowerCase().includes(query);
                                
            return categoryMatch && searchMatch;
        });

        renderUpdates();
    }

    function renderUpdates() {
        if (state.filteredUpdates.length === 0) {
            showEmptyState(true);
            return;
        }
        
        showEmptyState(false);
        notesGrid.innerHTML = '';
        
        state.filteredUpdates.forEach(item => {
            const card = document.createElement('article');
            card.className = 'note-card';
            card.id = `card-${item.id}`;
            
            const badgeClass = `badge ${item.type.toLowerCase()}`;
            
            card.innerHTML = `
                <div class="note-card-header">
                    <div class="note-meta-left">
                        <span class="${badgeClass}">${item.type}</span>
                        <time class="note-date" datetime="${item.date}">${item.date}</time>
                    </div>
                    ${item.link ? `
                        <a href="${item.link}" target="_blank" rel="noopener noreferrer" class="btn-anchor" title="View official release notes anchor">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                                <polyline points="15 3 21 3 21 9"></polyline>
                                <line x1="10" y1="14" x2="21" y2="3"></line>
                            </svg>
                        </a>
                    ` : ''}
                </div>
                <div class="note-body">
                    ${item.html}
                </div>
                <div class="note-card-footer">
                    <button class="btn-tweet-action" data-id="${item.id}" aria-label="Tweet this release note">
                        <!-- Custom X icon -->
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                        </svg>
                        <span>Tweet</span>
                    </button>
                </div>
            `;
            
            notesGrid.appendChild(card);
        });
        
        // Add tweet action listeners
        document.querySelectorAll('.btn-tweet-action').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const updateId = btn.getAttribute('data-id');
                const updateItem = state.updates.find(u => u.id === updateId);
                if (updateItem) {
                    openTweetModal(updateItem);
                }
            });
        });
    }

    // ----------------------------------------------------
    // Tweet Modal Logic
    // ----------------------------------------------------

    // Twitter handles URLs as exactly 23 characters.
    function calculateTweetLength(text) {
        // Regex to match URLs
        const urlRegex = /https?:\/\/[^\s]+/g;
        let formattedText = text;
        
        // Replace all matches with a 23-char placeholder
        formattedText = formattedText.replace(urlRegex, 'x'.repeat(23));
        
        return formattedText.length;
    }

    function openTweetModal(item) {
        state.activeTweet = item;
        
        // Create professional draft:
        // "📢 BigQuery Release Note: [Type] (June 15, 2026)\n\n[Body truncated to fit]\n\nRead more: [Link]"
        const tweetHeader = `📢 BigQuery Update | ${item.type} (${item.date})\n\n`;
        const tweetFooter = item.link ? `\n\nRead more: ${item.link}` : '';
        
        // Calculate space for details body (including Twitter URL 23 character rule)
        const headerLen = calculateTweetLength(tweetHeader);
        const footerLen = calculateTweetLength(tweetFooter);
        const remainingSpace = 280 - headerLen - footerLen - 3; // -3 for ellipsis '...'
        
        let bodySnippet = item.text;
        if (calculateTweetLength(bodySnippet) > remainingSpace) {
            // Truncate body to fit
            // Let's do a character slice and try to chop on whitespace if possible
            let charSlice = bodySnippet.slice(0, remainingSpace);
            const lastSpace = charSlice.lastIndexOf(' ');
            if (lastSpace > remainingSpace * 0.7) {
                charSlice = charSlice.slice(0, lastSpace);
            }
            bodySnippet = charSlice.trim() + '...';
        }
        
        const initialTweetText = `${tweetHeader}${bodySnippet}${tweetFooter}`;
        
        // Set values in textarea and setup UI
        tweetTextarea.value = initialTweetText;
        updateTweetCharCount();
        
        // Open Modal
        tweetModal.classList.remove('hidden');
        setTimeout(() => {
            tweetModal.classList.add('active');
            tweetModal.setAttribute('aria-hidden', 'false');
        }, 10);
    }

    function closeTweetModal() {
        tweetModal.classList.remove('active');
        tweetModal.setAttribute('aria-hidden', 'true');
        setTimeout(() => {
            tweetModal.classList.add('hidden');
        }, 300); // match CSS transition duration
    }

    function updateTweetCharCount() {
        const text = tweetTextarea.value;
        const length = calculateTweetLength(text);
        
        tweetCharCount.textContent = `${length} / 280`;
        
        // Compute percentage for progress bar (cap at 100%)
        const percentage = Math.min((length / 280) * 100, 100);
        tweetCharProgress.style.width = `${percentage}%`;
        
        // Reset classes
        tweetCharCount.className = '';
        tweetCharProgress.className = 'progress-bar';
        tweetLengthWarning.classList.add('hidden');
        btnPostTweet.classList.remove('disabled');
        btnPostTweet.disabled = false;
        
        if (length > 280) {
            tweetCharCount.className = 'error';
            tweetCharProgress.className = 'progress-bar error';
            tweetLengthWarning.classList.remove('hidden');
            btnPostTweet.classList.add('disabled');
            btnPostTweet.disabled = true;
        } else if (length >= 250) {
            tweetCharCount.className = 'warning';
            tweetCharProgress.className = 'progress-bar warning';
        }
    }

    // ----------------------------------------------------
    // Clipboard Toast helper
    // ----------------------------------------------------
    
    function showToast(message) {
        toastMessage.textContent = message;
        toast.classList.remove('hidden');
        setTimeout(() => {
            toast.classList.add('active');
        }, 10);
        
        setTimeout(() => {
            toast.classList.remove('active');
            setTimeout(() => {
                toast.classList.add('hidden');
            }, 300);
        }, 2500);
    }

    // ----------------------------------------------------
    // Event Listeners
    // ----------------------------------------------------

    // Refresh Release Notes
    btnRefresh.addEventListener('click', () => {
        fetchReleases(true);
    });

    // Search bar functionality
    searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        
        if (state.searchQuery.trim() !== '') {
            searchClear.classList.remove('hidden');
        } else {
            searchClear.classList.add('hidden');
        }
        
        applyFiltersAndSearch();
    });

    // Clear search button
    searchClear.addEventListener('click', () => {
        searchInput.value = '';
        state.searchQuery = '';
        searchClear.classList.add('hidden');
        searchInput.focus();
        applyFiltersAndSearch();
    });

    // Filter pills selection
    filterPills.forEach(pill => {
        pill.addEventListener('click', () => {
            // Remove active class from all pills
            filterPills.forEach(p => {
                p.classList.remove('active');
                p.setAttribute('aria-selected', 'false');
            });
            
            // Set active status on selected pill
            pill.classList.add('active');
            pill.setAttribute('aria-selected', 'true');
            
            state.currentFilter = pill.getAttribute('data-filter');
            applyFiltersAndSearch();
        });
    });

    // Tweet modal textarea edit
    tweetTextarea.addEventListener('input', updateTweetCharCount);

    // Close Tweet Modal
    btnCloseModal.addEventListener('click', closeTweetModal);
    
    // Close modal if clicked outside modal-content
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) {
            closeTweetModal();
        }
    });

    // Esc key closes modal
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !tweetModal.classList.contains('hidden')) {
            closeTweetModal();
        }
    });

    // Copy tweet button
    btnCopyTweet.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(tweetTextarea.value);
            showToast('Draft copied to clipboard!');
        } catch (err) {
            console.error('Failed to copy text: ', err);
            // Fallback for older browsers
            tweetTextarea.select();
            document.execCommand('copy');
            showToast('Draft copied to clipboard!');
        }
    });

    // Post to X button
    btnPostTweet.addEventListener('click', () => {
        if (btnPostTweet.classList.contains('disabled')) return;
        
        const tweetText = tweetTextarea.value;
        const twitterIntentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
        window.open(twitterIntentUrl, '_blank', 'noopener,noreferrer');
        closeTweetModal();
    });

    // ----------------------------------------------------
    // Initialization
    // ----------------------------------------------------
    fetchReleases();
});
