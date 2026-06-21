/**
 * BigQuery Release Intelligence Dashboard - Client Application
 * Handles state, asynchronous XML fetching, filtering, searching, and custom Twitter sharing.
 */

// ============================================================================
// APPLICATION STATE
// ============================================================================
const state = {
    releases: [],          // Pure list of all parsed release updates
    filteredReleases: [],  // Filtered/searched list currently being shown
    selectedCategory: 'all',// Selected filter category
    searchQuery: '',       // Active search keyword
    activeTweetText: '',   // Text currently drafted in the composer
    activeTweetUrl: '',    // Link associated with the drafted release
};

// ============================================================================
// DOM ELEMENTS
// ============================================================================
const elements = {
    // Navigation & Header
    refreshBtn: document.getElementById('refreshBtn'),
    refreshSpinner: document.getElementById('refreshSpinner'),
    searchInput: document.getElementById('searchInput'),
    clearSearch: document.getElementById('clearSearch'),
    categoryFilters: document.getElementById('categoryFilters'),
    
    // Stats Values
    statTotal: document.getElementById('statTotal'),
    statFeatures: document.getElementById('statFeatures'),
    statIssues: document.getElementById('statIssues'),
    
    // Category Badges
    badgeAll: document.getElementById('badgeAll'),
    badgeFeature: document.getElementById('badgeFeature'),
    badgeAnnouncement: document.getElementById('badgeAnnouncement'),
    badgeIssue: document.getElementById('badgeIssue'),
    badgeResolved: document.getElementById('badgeResolved'),
    badgeDeprecated: document.getElementById('badgeDeprecated'),
    
    // Container Views
    feedGrid: document.getElementById('feedGrid'),
    loadingState: document.getElementById('loadingState'),
    emptyState: document.getElementById('emptyState'),
    errorState: document.getElementById('errorState'),
    errorMessage: document.getElementById('errorMessage'),
    
    // Buttons
    retryBtn: document.getElementById('retryBtn'),
    resetFiltersBtn: document.getElementById('resetFiltersBtn'),
    
    // Modal Elements
    tweetModal: document.getElementById('tweetModal'),
    closeModalBtn: document.getElementById('closeModalBtn'),
    tweetTextArea: document.getElementById('tweetTextArea'),
    tweetPreviewText: document.getElementById('tweetPreviewText'),
    charCount: document.getElementById('charCount'),
    charProgress: document.getElementById('charProgress'),
    charCountWarning: document.getElementById('charCountWarning'),
    copyTweetBtn: document.getElementById('copyTweetBtn'),
    postTweetBtn: document.getElementById('postTweetBtn'),
    toastContainer: document.getElementById('toastContainer'),
};

// ============================================================================
// INITIALIZATION
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
    initEventListeners();
    fetchReleases();
});

// ============================================================================
// EVENT LISTENERS REGISTER
// ============================================================================
function initEventListeners() {
    // Refresh button trigger
    elements.refreshBtn.addEventListener('click', () => {
        fetchReleases(true);
    });

    // Live search filter input
    elements.searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value.trim().toLowerCase();
        toggleClearSearchButton();
        applyFilters();
    });

    // Clear search button trigger
    elements.clearSearch.addEventListener('click', () => {
        elements.searchInput.value = '';
        state.searchQuery = '';
        toggleClearSearchButton();
        applyFilters();
        elements.searchInput.focus();
    });

    // Category button filters trigger
    elements.categoryFilters.addEventListener('click', (e) => {
        const btn = e.target.closest('.filter-btn');
        if (!btn) return;
        
        // Remove active class from all filters and set active on clicked
        document.querySelectorAll('.filter-btn').forEach(f => f.classList.remove('active'));
        btn.classList.add('active');
        
        state.selectedCategory = btn.dataset.category;
        applyFilters();
    });

    // Retry and reset actions
    elements.retryBtn.addEventListener('click', () => fetchReleases());
    elements.resetFiltersBtn.addEventListener('click', resetFilters);

    // Modal close controls
    elements.closeModalBtn.addEventListener('click', closeTweetComposer);
    elements.tweetModal.addEventListener('click', (e) => {
        if (e.target === elements.tweetModal) closeTweetComposer();
    });
    
    // Close modal on Escape key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && elements.tweetModal.style.display !== 'none') {
            closeTweetComposer();
        }
    });

    // Live sync textarea editor with live preview and character counter
    elements.tweetTextArea.addEventListener('input', (e) => {
        state.activeTweetText = e.target.value;
        updateTweetComposerUI();
    });

    // Attach quick tags click handlers
    document.querySelectorAll('.tag-chip').forEach(chip => {
        chip.addEventListener('click', () => {
            const tag = chip.dataset.tag;
            // Append tag to text area with proper spacing
            const textarea = elements.tweetTextArea;
            const space = textarea.value.length > 0 && !textarea.value.endsWith(' ') ? ' ' : '';
            
            textarea.value = textarea.value + space + tag;
            state.activeTweetText = textarea.value;
            updateTweetComposerUI();
            textarea.focus();
        });
    });

    // Action button clicks inside the modal composer
    elements.copyTweetBtn.addEventListener('click', copyTweetToClipboard);
    elements.postTweetBtn.addEventListener('click', shareOnTwitter);
}

// ============================================================================
// DATA FETCHING & PARSING
// ============================================================================
async function fetchReleases(isForcedRefresh = false) {
    showLoading();
    
    if (isForcedRefresh) {
        elements.refreshSpinner.classList.add('spinning');
        elements.refreshBtn.classList.add('btn-secondary');
        elements.refreshBtn.classList.remove('btn-primary');
        elements.refreshBtn.querySelector('span').textContent = 'Refreshing...';
    }
    
    try {
        // Appending timestamp to avoid any browser cache issues
        const response = await fetch(`/api/releases?t=${Date.now()}`);
        const data = await response.json();
        
        if (!response.ok || !data.success) {
            throw new Error(data.error || 'Server returned an invalid response.');
        }
        
        state.releases = data.updates;
        updateBadgesAndStats();
        applyFilters();
        
        if (isForcedRefresh) {
            showToast('Release notes successfully refreshed!', 'success');
        }
    } catch (error) {
        console.error('Fetch error:', error);
        showError(error.message);
        if (isForcedRefresh) {
            showToast('Failed to refresh data. Please check your network connection.', 'error');
        }
    } finally {
        if (isForcedRefresh) {
            elements.refreshSpinner.classList.remove('spinning');
            elements.refreshBtn.classList.remove('btn-secondary');
            elements.refreshBtn.classList.add('btn-primary');
            elements.refreshBtn.querySelector('span').textContent = 'Refresh';
        }
    }
}

// ============================================================================
// STATE MUTATORS & FILTERS
// ============================================================================
function applyFilters() {
    state.filteredReleases = state.releases.filter(release => {
        // 1. Category Filter Match
        const categoryMatch = state.selectedCategory === 'all' || 
                              release.category.toLowerCase() === state.selectedCategory.toLowerCase();
        
        // 2. Search query Match (looks in Category, Date, text, or HTML content)
        const matchesQuery = !state.searchQuery || 
                             release.category.toLowerCase().includes(state.searchQuery) ||
                             release.date.toLowerCase().includes(state.searchQuery) ||
                             release.text.toLowerCase().includes(state.searchQuery);
                             
        return categoryMatch && matchesQuery;
    });

    renderReleases();
}

function resetFilters() {
    // Reset search
    elements.searchInput.value = '';
    state.searchQuery = '';
    toggleClearSearchButton();
    
    // Reset categories (click 'All Updates' filter)
    const allBtn = document.querySelector('.filter-btn[data-category="all"]');
    if (allBtn) allBtn.click();
}

function toggleClearSearchButton() {
    if (state.searchQuery.length > 0) {
        elements.clearSearch.style.display = 'block';
    } else {
        elements.clearSearch.style.display = 'none';
    }
}

// ============================================================================
// STATS & BADGES COMPUTATION
// ============================================================================
function updateBadgesAndStats() {
    const list = state.releases;
    
    // Calculations
    const total = list.length;
    const features = list.filter(r => r.category.toLowerCase() === 'feature').length;
    const announcements = list.filter(r => r.category.toLowerCase() === 'announcement').length;
    const issues = list.filter(r => r.category.toLowerCase() === 'issue').length;
    const resolved = list.filter(r => r.category.toLowerCase() === 'resolved').length;
    const deprecated = list.filter(r => r.category.toLowerCase() === 'deprecated').length;
    
    // Inject header stats with minor pop animations
    elements.statTotal.textContent = total;
    elements.statFeatures.textContent = features;
    elements.statIssues.textContent = issues;
    
    // Inject filter button badges
    elements.badgeAll.textContent = total;
    elements.badgeFeature.textContent = features;
    elements.badgeAnnouncement.textContent = announcements;
    elements.badgeIssue.textContent = issues;
    elements.badgeResolved.textContent = resolved;
    elements.badgeDeprecated.textContent = deprecated;
}

// ============================================================================
// VIEW RENDERING
// ============================================================================
function renderReleases() {
    if (state.releases.length === 0) {
        // Show empty if API returned zero elements, though rare
        showEmpty();
        return;
    }
    
    if (state.filteredReleases.length === 0) {
        showEmpty();
        return;
    }

    elements.feedGrid.innerHTML = '';
    
    state.filteredReleases.forEach(release => {
        const card = document.createElement('div');
        const catClass = `cat-${release.category.toLowerCase()}`;
        card.className = `release-card ${catClass}`;
        card.id = release.id;
        
        // Icon selector based on category
        let categoryIcon = 'fa-solid fa-bell';
        if (release.category.toLowerCase() === 'feature') categoryIcon = 'fa-solid fa-star';
        else if (release.category.toLowerCase() === 'announcement') categoryIcon = 'fa-solid fa-bullhorn';
        else if (release.category.toLowerCase() === 'issue') categoryIcon = 'fa-solid fa-circle-exclamation';
        else if (release.category.toLowerCase() === 'resolved') categoryIcon = 'fa-solid fa-circle-check';
        else if (release.category.toLowerCase() === 'deprecated') categoryIcon = 'fa-solid fa-circle-minus';
        
        card.innerHTML = `
            <div class="card-header">
                <span class="category-tag">
                    <i class="${categoryIcon}"></i> ${release.category}
                </span>
                <span class="card-date">
                    <i class="fa-regular fa-calendar"></i> ${release.date}
                </span>
            </div>
            <div class="card-body">
                ${release.html}
            </div>
            <div class="card-footer">
                <a href="${release.link}" target="_blank" rel="noopener noreferrer" class="card-link" title="Open official release notes page">
                    Official Docs <i class="fa-solid fa-arrow-up-right-from-square"></i>
                </a>
                <button class="card-tweet-btn" onclick="openTweetComposer('${release.id}')">
                    <i class="fa-brands fa-x-twitter"></i> Tweet Update
                </button>
            </div>
        `;
        
        elements.feedGrid.appendChild(card);
    });
    
    showFeed();
}

// ============================================================================
// COMPOSER & TWITTER SHARING LOGIC
// ============================================================================
window.openTweetComposer = function(updateId) {
    const release = state.releases.find(r => r.id === updateId);
    if (!release) return;

    // Craft standard beautiful Tweet with ideal formatting
    // Default tweet length is restricted. Let's make a compact beautiful summary.
    const title = `BigQuery Update [${release.date}]`;
    const tag = `#${release.category}`;
    
    // We truncate text intelligently to make sure title + link + tags fit comfortably in 280 chars
    // Max description length = 280 - Title length - Link length (always 23 on Twitter) - Tag length - Spacing
    const titleAndLinkOverhead = title.length + 25 + tag.length + 15; // approximate overhead
    const maxDescLength = 280 - titleAndLinkOverhead;
    
    const truncatedDesc = truncateString(release.text, maxDescLength);
    
    // Assemble the draft
    const draftText = `${title}\n\n📢 ${truncatedDesc}\n\nSource: ${release.link}\n${tag} #GoogleCloud`;
    
    state.activeTweetText = draftText;
    state.activeTweetUrl = release.link;
    
    // Update inputs and show modal
    elements.tweetTextArea.value = draftText;
    updateTweetComposerUI();
    
    elements.tweetModal.style.display = 'flex';
    elements.tweetTextArea.focus();
    
    // Subtle slide up animation reset
    elements.tweetModal.querySelector('.modal-container').style.animation = 'none';
    setTimeout(() => {
        elements.tweetModal.querySelector('.modal-container').style.animation = '';
    }, 10);
};

function closeTweetComposer() {
    elements.tweetModal.style.display = 'none';
}

function updateTweetComposerUI() {
    const text = state.activeTweetText;
    elements.tweetPreviewText.textContent = text || "Draft your tweet text inside the composer panel...";
    
    // Character limit calculation
    const count = text.length;
    const limit = 280;
    const remaining = limit - count;
    
    elements.charCount.textContent = remaining >= 0 ? remaining : Math.abs(remaining);
    
    // Manage Circular Progress Indicator
    const radius = 14;
    const circumference = 2 * Math.PI * radius; // 87.96
    elements.charProgress.style.strokeDasharray = `${circumference} ${circumference}`;
    
    if (count <= limit) {
        // Compute offset
        const percentage = count / limit;
        const offset = circumference - (percentage * circumference);
        elements.charProgress.style.strokeDashoffset = offset;
        
        // Progress color indicators
        if (remaining <= 20) {
            elements.charProgress.style.stroke = '#f59e0b'; // Amber warning near limit
            elements.charCount.style.color = '#f59e0b';
        } else {
            elements.charProgress.style.stroke = '#38bdf8'; // Normal sky blue
            elements.charCount.style.color = 'var(--text-secondary)';
        }
        elements.charCountWarning.style.display = 'none';
        elements.postTweetBtn.disabled = false;
        elements.postTweetBtn.style.opacity = '1';
    } else {
        // Exceeded state
        elements.charProgress.style.strokeDashoffset = 0;
        elements.charProgress.style.stroke = '#ef4444'; // Red error
        elements.charCount.style.color = '#ef4444';
        elements.charCountWarning.style.display = 'block';
        elements.postTweetBtn.disabled = true;
        elements.postTweetBtn.style.opacity = '0.5';
    }
}

function truncateString(str, num) {
    if (str.length <= num) return str;
    
    // Cut off to num characters minus 3
    const truncated = str.slice(0, num - 3);
    // Cut cleanly on last space if possible
    const lastSpace = truncated.lastIndexOf(' ');
    if (lastSpace > num * 0.6) {
        return truncated.slice(0, lastSpace) + '...';
    }
    return truncated + '...';
}

function shareOnTwitter() {
    const text = elements.tweetTextArea.value;
    if (text.length > 280) {
        showToast("Post is too long to share directly on Twitter (X). Consider shortening it.", "error");
        return;
    }
    
    const encodedText = encodeURIComponent(text);
    // Twitter Web Intent URL
    const url = `https://twitter.com/intent/tweet?text=${encodedText}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    
    showToast("Opening Twitter share window!", "success");
    closeTweetComposer();
}

async function copyTweetToClipboard() {
    const text = elements.tweetTextArea.value;
    try {
        await navigator.clipboard.writeText(text);
        showToast("Tweet copied to clipboard!", "success");
    } catch (err) {
        console.error("Clipboard copy failed:", err);
        // Fallback for older browsers
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.style.position = "fixed";  // Avoid scrolling to bottom
        document.body.appendChild(textarea);
        textarea.select();
        try {
            document.execCommand("copy");
            showToast("Tweet copied to clipboard!", "success");
        } catch (e) {
            showToast("Failed to copy text. Please select and copy manually.", "error");
        }
        document.body.removeChild(textarea);
    }
}

// ============================================================================
// UI STATE MANIPULATORS
// ============================================================================
function showLoading() {
    elements.loadingState.style.display = 'grid';
    elements.feedGrid.style.display = 'none';
    elements.emptyState.style.display = 'none';
    elements.errorState.style.display = 'none';
}

function showFeed() {
    elements.loadingState.style.display = 'none';
    elements.feedGrid.style.display = 'grid';
    elements.emptyState.style.display = 'none';
    elements.errorState.style.display = 'none';
}

function showEmpty() {
    elements.loadingState.style.display = 'none';
    elements.feedGrid.style.display = 'none';
    elements.emptyState.style.display = 'block';
    elements.errorState.style.display = 'none';
}

function showError(msg) {
    elements.loadingState.style.display = 'none';
    elements.feedGrid.style.display = 'none';
    elements.emptyState.style.display = 'none';
    elements.errorState.style.display = 'block';
    elements.errorMessage.textContent = msg || 'There was an issue fetching the BigQuery feed. Google\'s server might be temporarily down or slow to respond.';
}

// ============================================================================
// TOAST NOTIFICATIONS SYSTEM
// ============================================================================
function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    const toastClass = type === 'success' ? 'toast-success' : 'toast-error';
    const toastIcon = type === 'success' ? 'fa-solid fa-circle-check' : 'fa-solid fa-circle-xmark';
    
    toast.className = `toast ${toastClass}`;
    toast.innerHTML = `
        <i class="${toastIcon} toast-icon"></i>
        <span>${message}</span>
    `;
    
    elements.toastContainer.appendChild(toast);
    
    // Auto-remove toast after 4 seconds
    setTimeout(() => {
        toast.style.animation = 'toast-slide-in 0.3s cubic-bezier(0.16, 1, 0.3, 1) reverse forwards';
        toast.addEventListener('animationend', () => {
            toast.remove();
        });
    }, 3700);
}
