// State Management
let allReleases = [];
let filteredReleases = [];
let currentCategory = 'all';
let searchKeyword = '';
let selectedRelease = null;

// DOM Elements
const btnRefresh = document.getElementById('btn-refresh');
const lastUpdatedBadge = document.getElementById('last-updated-badge');
const searchBox = document.getElementById('search-box');
const clearSearchBtn = document.getElementById('clear-search');
const filterChipsContainer = document.getElementById('filter-chips');
const releasesContainer = document.getElementById('releases-container');

// State Overlays
const feedLoading = document.getElementById('feed-loading');
const feedEmpty = document.getElementById('feed-empty');
const feedError = document.getElementById('feed-error');
const errorMessageText = document.getElementById('error-message-text');
const btnRetryFetch = document.getElementById('btn-retry-fetch');
const btnResetFilters = document.getElementById('btn-reset-filters');

// Stats Elements
const statTotal = document.getElementById('stat-total');
const statFeatures = document.getElementById('stat-features');
const statChanges = document.getElementById('stat-changes');
const statFixes = document.getElementById('stat-fixes');

// Modal Elements
const tweetModal = document.getElementById('tweet-modal');
const tweetTextarea = document.getElementById('tweet-textarea');
const tweetLinkUrl = document.getElementById('tweet-link-url');
const hashtagChipsContainer = document.getElementById('hashtag-chips');
const btnCloseTweetModal = document.getElementById('btn-close-tweet-modal');
const btnCancelTweet = document.getElementById('btn-cancel-tweet');
const btnSubmitTweet = document.getElementById('btn-submit-tweet');
const charProgressCircle = document.getElementById('char-progress-circle');
const charCountSpan = document.getElementById('char-count');

// Constants
const MAX_TWEET_CHARS = 280;
const TWEET_URL = "https://cloud.google.com/bigquery/docs/release-notes";

// Initialize Page
document.addEventListener('DOMContentLoaded', () => {
    fetchReleases();
    setupEventListeners();
});

// Event Listeners Setup
function setupEventListeners() {
    // Refresh button click
    btnRefresh.addEventListener('click', () => fetchReleases(true));
    
    // Retry button on error screen
    btnRetryFetch.addEventListener('click', () => fetchReleases(true));
    
    // Reset filters button on empty screen
    btnResetFilters.addEventListener('click', resetFilters);

    // Search box input
    searchBox.addEventListener('input', (e) => {
        searchKeyword = e.target.value.toLowerCase().trim();
        clearSearchBtn.style.display = searchKeyword ? 'block' : 'none';
        applyFilters();
    });

    // Clear search button
    clearSearchBtn.addEventListener('click', () => {
        searchBox.value = '';
        searchKeyword = '';
        clearSearchBtn.style.display = 'none';
        applyFilters();
        searchBox.focus();
    });

    // Category Filter Chips
    filterChipsContainer.addEventListener('click', (e) => {
        const chip = e.target.closest('.chip');
        if (!chip) return;
        
        // Remove active class from previous
        filterChipsContainer.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
        // Add to clicked
        chip.classList.add('active');
        
        currentCategory = chip.dataset.category;
        applyFilters();
    });

    // Close Modal Events
    btnCloseTweetModal.addEventListener('click', closeComposer);
    btnCancelTweet.addEventListener('click', closeComposer);
    
    // Close modal when clicking outside card
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) {
            closeComposer();
        }
    });

    // Textarea input character count & progress ring
    tweetTextarea.addEventListener('input', updateCharCount);

    // Submit Tweet button
    btnSubmitTweet.addEventListener('click', submitTweet);

    // Hashtag toggles in modal
    hashtagChipsContainer.addEventListener('click', (e) => {
        const tagChip = e.target.closest('.hashtag-chip');
        if (!tagChip) return;
        
        tagChip.classList.toggle('active');
        regenerateTweetText();
    });
}

// Fetch Release Notes
async function fetchReleases(forceRefresh = false) {
    showLoadingState();
    
    // Add spinning animation to refresh icon
    const refreshIcon = btnRefresh.querySelector('.icon-refresh');
    if (refreshIcon) refreshIcon.classList.add('spinning');
    btnRefresh.disabled = true;

    try {
        const url = `/api/releases${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const result = await response.json();
        
        if (result.status === 'success' || result.status === 'warning') {
            allReleases = result.data;
            
            // Format Last Updated Text
            const fetchDate = new Date(result.last_fetched * 1000);
            lastUpdatedBadge.textContent = `Updated: ${fetchDate.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}`;
            
            if (result.status === 'warning') {
                showToast(result.message, 'error');
            } else if (forceRefresh) {
                showToast('Release notes successfully refreshed!', 'success');
            }
            
            updateStats();
            applyFilters();
        } else {
            throw new Error(result.message || 'Unknown server error');
        }
        
    } catch (err) {
        console.error('Error fetching release notes:', err);
        showErrorState(err.message || 'Failed to fetch release notes from server.');
    } finally {
        if (refreshIcon) refreshIcon.classList.remove('spinning');
        btnRefresh.disabled = false;
    }
}

// Normalized category checker helper
function getNormalizedCategory(category) {
    const cat = category.toLowerCase().trim();
    if (cat.includes('feature') || cat === 'ga' || cat === 'beta') return 'feature';
    if (cat.includes('change') || cat.includes('update') || cat.includes('driver')) return 'change';
    if (cat.includes('fix') || cat.includes('resolve') || cat.includes('security')) return 'fix';
    if (cat.includes('deprecation') || cat.includes('deprecated')) return 'deprecation';
    return 'other';
}

// Filter release notes
function applyFilters() {
    filteredReleases = allReleases.filter(note => {
        // 1. Category Filter
        const noteCat = getNormalizedCategory(note.category);
        if (currentCategory !== 'all' && noteCat !== currentCategory) {
            return false;
        }
        
        // 2. Search Keyword Filter
        if (searchKeyword) {
            const dateMatch = note.date.toLowerCase().includes(searchKeyword);
            const catMatch = note.category.toLowerCase().includes(searchKeyword);
            const contentMatch = note.content_text.toLowerCase().includes(searchKeyword);
            return dateMatch || catMatch || contentMatch;
        }
        
        return true;
    });
    
    renderReleases();
}

// Render release cards in the feed
function renderReleases() {
    if (filteredReleases.length === 0) {
        showEmptyState();
        return;
    }
    
    releasesContainer.innerHTML = '';
    
    filteredReleases.forEach(note => {
        const normCat = getNormalizedCategory(note.category);
        const card = document.createElement('div');
        card.className = `glass-card release-card cat-${normCat}`;
        
        card.innerHTML = `
            <div class="card-meta">
                <div class="card-meta-left">
                    <span class="badge badge-${normCat}">${note.category}</span>
                    <span class="card-date">${note.date}</span>
                </div>
            </div>
            <div class="card-content">
                ${note.content_html}
            </div>
            <div class="card-actions">
                <button class="btn-card-action btn-tweet-card" data-id="${note.id}">
                    <svg viewBox="0 0 24 24" fill="currentColor" style="width: 0.9rem; height: 0.9rem;">
                        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                    </svg>
                    <span>Tweet This</span>
                </button>
                <button class="btn-card-action btn-copy-card" data-id="${note.id}">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width: 0.9rem; height: 0.9rem;">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                    </svg>
                    <span>Copy Text</span>
                </button>
            </div>
        `;
        
        releasesContainer.appendChild(card);
    });

    // Wire up events on the newly generated cards
    releasesContainer.querySelectorAll('.btn-tweet-card').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const noteId = e.currentTarget.dataset.id;
            const note = allReleases.find(n => n.id === noteId);
            if (note) openComposer(note);
        });
    });

    releasesContainer.querySelectorAll('.btn-copy-card').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const noteId = e.currentTarget.dataset.id;
            const note = allReleases.find(n => n.id === noteId);
            if (note) {
                try {
                    await navigator.clipboard.writeText(`[BigQuery Release - ${note.date}] (${note.category})\n${note.content_text}`);
                    showToast('Release note copied to clipboard!', 'success');
                } catch (err) {
                    showToast('Failed to copy to clipboard.', 'error');
                }
            }
        });
    });
    
    showFeedState();
}

// Update statistics counters
function updateStats() {
    statTotal.textContent = allReleases.length;
    
    const features = allReleases.filter(n => getNormalizedCategory(n.category) === 'feature').length;
    const changes = allReleases.filter(n => getNormalizedCategory(n.category) === 'change').length;
    const fixes = allReleases.filter(n => getNormalizedCategory(n.category) === 'fix').length;
    
    statFeatures.textContent = features;
    statChanges.textContent = changes;
    statFixes.textContent = fixes;
}

// Reset filters state
function resetFilters() {
    searchBox.value = '';
    searchKeyword = '';
    clearSearchBtn.style.display = 'none';
    
    filterChipsContainer.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
    filterChipsContainer.querySelector('[data-category="all"]').classList.add('active');
    
    currentCategory = 'all';
    applyFilters();
}

// UI State Toggles
function showLoadingState() {
    feedLoading.style.display = 'flex';
    feedEmpty.style.display = 'none';
    feedError.style.display = 'none';
    releasesContainer.style.display = 'none';
}

function showEmptyState() {
    feedLoading.style.display = 'none';
    feedEmpty.style.display = 'flex';
    feedError.style.display = 'none';
    releasesContainer.style.display = 'none';
}

function showErrorState(msg) {
    errorMessageText.textContent = msg;
    feedLoading.style.display = 'none';
    feedEmpty.style.display = 'none';
    feedError.style.display = 'flex';
    releasesContainer.style.display = 'none';
}

function showFeedState() {
    feedLoading.style.display = 'none';
    feedEmpty.style.display = 'none';
    feedError.style.display = 'none';
    releasesContainer.style.display = 'flex';
}

// --- Tweet Composer Modal Core ---

// Open custom Tweet Composer
function openComposer(note) {
    selectedRelease = note;
    
    // Clear and reset hashtag active classes to default
    hashtagChipsContainer.querySelectorAll('.hashtag-chip').forEach(chip => {
        const tag = chip.dataset.hashtag;
        if (tag === '#BigQuery' || tag === '#GoogleCloud') {
            chip.classList.add('active');
        } else {
            chip.classList.remove('active');
        }
    });

    regenerateTweetText();
    
    // Show Modal
    tweetModal.classList.add('active');
    tweetTextarea.focus();
}

// Close Tweet Composer
function closeComposer() {
    tweetModal.classList.remove('active');
    selectedRelease = null;
}

// Re-generate tweet body text based on selection and active hashtags
function regenerateTweetText() {
    if (!selectedRelease) return;
    
    // Gather active hashtags
    const activeHashtags = Array.from(hashtagChipsContainer.querySelectorAll('.hashtag-chip.active'))
        .map(chip => chip.dataset.hashtag);
    
    const hashtagsStr = activeHashtags.join(' ');
    
    // Template pieces
    const header = `BigQuery Update (${selectedRelease.date}): `;
    const linkStr = `\n\nRead more: `; // We display link-url box separately or inside tweet
    
    // Let's calculate budget for the main description snippet
    // Max characters = 280
    // URL takes 23 characters on Twitter regardless of actual length (via t.co wrapper)
    const tCoLength = 23;
    const spacingAndHashtagsLength = (hashtagsStr ? 1 : 0) + hashtagsStr.length + header.length + linkStr.length + tCoLength;
    const maxSnippetLength = MAX_TWEET_CHARS - spacingAndHashtagsLength;
    
    let snippet = selectedRelease.content_text;
    if (snippet.length > maxSnippetLength) {
        snippet = snippet.substring(0, maxSnippetLength - 4).trim() + "...";
    }
    
    // Combine text (link url will be passed to intent, so we show link in composer but X will structure it)
    const fullTweetText = `${header}${snippet}${(hashtagsStr ? '\n\n' + hashtagsStr : '')}`;
    
    tweetTextarea.value = fullTweetText;
    tweetLinkUrl.textContent = TWEET_URL;
    
    updateCharCount();
}

// Update the character count and the progress ring
function updateCharCount() {
    const currentLength = tweetTextarea.value.length;
    
    // Add t.co URL length to the estimate if link is active
    // But since the user edits text directly, we treat the text limit as 280 minus link if it goes through.
    // However, to keep it simple, we just show how much of the 280 textarea capacity is used.
    // Since we appended the URL text space in compose, user has direct control.
    // Twitter's URL is 23 characters, so let's check remaining space.
    // In our textarea we don't have the literal link in the box, we display it on the card below.
    // Thus, the characters in the textarea + 23 + 2 (newlines) must be <= 280.
    const urlBudgetOffset = 25; // 23 (t.co) + 2 (newlines)
    const totalEstimatedLength = currentLength + urlBudgetOffset;
    const remaining = MAX_TWEET_CHARS - totalEstimatedLength;
    
    charCountSpan.textContent = remaining;
    
    // Update progress circle
    const circleRadius = 11;
    const circumference = 2 * Math.PI * circleRadius; // ~69.11
    
    // Calculate progress fraction (clamped between 0 and 1)
    const fraction = Math.min(Math.max(totalEstimatedLength / MAX_TWEET_CHARS, 0), 1);
    const strokeDashoffset = circumference - (fraction * circumference);
    
    charProgressCircle.style.strokeDashoffset = strokeDashoffset;
    
    // Set circle stroke color based on remaining chars
    if (remaining < 0) {
        charProgressCircle.style.stroke = 'var(--color-deprecation)'; // Red
        charCountSpan.style.color = 'var(--color-deprecation)';
        btnSubmitTweet.disabled = true;
    } else if (remaining <= 20) {
        charProgressCircle.style.stroke = 'var(--color-fix)'; // Yellow
        charCountSpan.style.color = 'var(--color-fix)';
        btnSubmitTweet.disabled = false;
    } else {
        charProgressCircle.style.stroke = 'var(--accent-blue)'; // Blue
        charCountSpan.style.color = 'var(--text-secondary)';
        btnSubmitTweet.disabled = false;
    }
}

// Fire tweet action (X Web Intent)
function submitTweet() {
    const text = tweetTextarea.value;
    const url = TWEET_URL;
    
    // Twitter web intent format:
    // https://twitter.com/intent/tweet?text=TEXT&url=URL
    const intentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
    
    window.open(intentUrl, '_blank', 'width=550,height=420,referrerpolicy=no-referrer');
    closeComposer();
    showToast('Tweet intent opened!', 'success');
}

// --- Toast System ---
function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    // Pick an icon based on type
    let iconSvg = '';
    if (type === 'success') {
        iconSvg = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="var(--color-feature)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
    } else if (type === 'error') {
        iconSvg = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="var(--color-deprecation)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
    } else {
        iconSvg = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="var(--accent-blue)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`;
    }
    
    toast.innerHTML = `
        ${iconSvg}
        <span class="toast-message">${message}</span>
        <button class="toast-close">&times;</button>
    `;
    
    // Add close button functionality
    toast.querySelector('.toast-close').addEventListener('click', () => removeToast(toast));
    
    container.appendChild(toast);
    
    // Auto-remove after 4 seconds
    setTimeout(() => {
        if (toast.parentNode) {
            removeToast(toast);
        }
    }, 4500);
}

function removeToast(toast) {
    toast.classList.add('removing');
    toast.addEventListener('animationend', () => {
        toast.remove();
    });
}
