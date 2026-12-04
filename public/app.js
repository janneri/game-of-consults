// Map relaxation activities to icons
const RELAXATION_ACTIVITY_ICONS = {
    'beer': '🍺',
    'music': '🎵',
    'dancing': '💃',
    'karaoke': '🎤',
    'board games': '🎲',
    'yoga': '🧘',
    'meditation': '🧘‍♂️',
    'table tennis': '🏓',
    'coffee': '☕',
    'chilling with friends': '🧑‍🤝‍🧑',
};

document.getElementById('register-bot-url').textContent =
    `${window.location.origin}/register-bot`;

// Helper to highlight activity with icon for rest events
function formatRestEvent(detail) {
    // Example: "BotName enjoyed beer → +20 energy"
    const match = detail.match(/enjoyed ([^→]+) → \+([0-9]+) energy/);
    if (match) {
        const activity = match[1].trim();
        const icon = RELAXATION_ACTIVITY_ICONS[activity] || '🎉';
        // Highlight activity name and show icon
        return detail.replace(
            activity,
            `<span class="relax-activity-icon">${icon}</span> <span class="relax-activity">${activity}</span>`
        );
    }
    return detail;
}
const socket = io();
const gameEndOverlay = document.getElementById('game-end-overlay');
const gameEndWinner = document.getElementById('game-end-winner');
const gameEndStandings = document.getElementById('game-end-standings');
const replayGameBtn = document.getElementById('replay-game-btn');
let lastPhase = null;
let lastRoundsInputPhase = null;
let currentState = null;
let timerInterval = null;
const botColors = {};
let nextColorIndex = 1;
const knownBotNames = new Set();

// Assign a consistent color to each bot
function getBotColor(botId) {
    if (!botColors[botId]) {
        botColors[botId] = nextColorIndex;
        nextColorIndex = (nextColorIndex % 20) + 1;
    }
    return `bot-color-${botColors[botId]}`;
}

// Update timer display
function updateTimer() {
    if (!currentState || !currentState.phaseEndsAt) {
        document.getElementById('next-turn-timer').textContent = 'Next Turn: -';
        return;
    }
    const ms = Math.max(0, currentState.phaseEndsAt - Date.now());
    const seconds = Math.ceil(ms / 1000);
    document.getElementById('next-turn-timer').textContent = `Next Turn: ${seconds}s`;
}

// Render game info header
function renderHeader(state) {
    document.getElementById('round-display').textContent = `${state.round}/${state.maxRounds}`;
    document.getElementById('bots-count').textContent = state.bots.length;

    // Update bottom-bar status
    const gameStatusIcon = document.getElementById('game-status-icon');
    const gameStatusText = document.getElementById('game-status-text');

    if (state.phase === 'end') {
        gameStatusIcon.textContent = '🏁';
        gameStatusIcon.classList.remove('pulse');
        gameStatusText.textContent = 'Game Ended';
    } else if (state.phase === 'play') {
        gameStatusIcon.textContent = '🟢';
        gameStatusIcon.classList.add('pulse');
        gameStatusText.textContent = 'Game Running';
    } else {
        gameStatusIcon.textContent = '🟡';
        gameStatusIcon.classList.remove('pulse');
        gameStatusText.textContent = 'Game Starting';
    }

    // Calculate total money in play
    const totalMoney = state.bots.reduce((sum, bot) => sum + (bot.money || 0), 0);
    document.getElementById('total-money-display').textContent = `Total Money in Play: $${totalMoney.toLocaleString()}`;

    // Update round display in footer
    document.getElementById('round-display-footer').textContent = state.round;
    document.getElementById('max-rounds-display').textContent = state.maxRounds;


    updateTimer();
}

// Render bot chip (main game view)
function renderBotChip(bot) {
    const colorClass = getBotColor(bot.id);
    const skillsText = Object.entries(bot.skills || {})
        .map(([skill, level]) => `${skill}:${level}`)
        .join(', ') || 'None';
    return `
        <div class="bot-chip ${colorClass}" title="${bot.name}: 💰${bot.money} ⚡${bot.energy} | Skills: ${skillsText}">
            <span class="bot-chip-icon">🤖</span>
            <span class="bot-chip-name">${bot.name}</span>
        </div>
    `;
}

// Render bot chip with remove button (for start overlay)
function renderRemovableBotChip(bot) {
    const colorClass = getBotColor(bot.id);
    const skillsText = Object.entries(bot.skills || {})
        .map(([skill, level]) => `${skill}:${level}`)
        .join(', ') || 'None';
    // Flex layout: icon, name, X button at end
    return `
        <div class="bot-chip ${colorClass}" title="${bot.name}: 💰${bot.money} ⚡${bot.energy} | Skills: ${skillsText}" style="display:flex;align-items:center;gap:4px;min-width:0;">
            <span class="bot-chip-icon">🤖</span>
            <span class="bot-chip-name" style="flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${bot.name}</span>
            <button class="remove-bot-btn" data-bot-name="${encodeURIComponent(bot.name)}" title="Remove bot" style="margin-left:6px;background:transparent;border:none;color:#ff6b6b;font-size:16px;font-weight:bold;cursor:pointer;line-height:1;">×</button>
        </div>
    `;
}

// Render bots and projects by area
function renderBotsAndProjectsByArea(state) {
    const areas = ['education', 'relaxation', 'easy-market', 'hard-market'];
    areas.forEach(area => {
        const botsInArea = state.bots.filter(bot => bot.area === area);
        const countEl = document.getElementById(`${area}-count`);
        const botsEl = document.getElementById(`${area}-bots`);

        countEl.textContent = botsInArea.length;
        botsEl.innerHTML = botsInArea.map(bot => renderBotChip(bot)).join('');

        // Render projects/courses for this area
        let areaDiv = document.getElementById(`area-${area}`);
        let oldProjects = areaDiv.querySelector('.area-projects');
        if (oldProjects) oldProjects.remove();

        if (area === 'education') {
            // Display courses in education area
            const courses = state.courses || [];
            if (courses.length > 0) {
                const coursesHtml = `<div class="area-projects">` +
                    courses.map(course => {
                        const skillsHtml = Object.entries(course.skillsGained || {})
                            .map(([skill, level]) => `<span class="skill-badge">${skill}: +${level}</span>`)
                            .join(' ');
                        return `<div class="area-project-card course-card">
                            <div class="area-project-card-header">
                                <span class="course-icon" title="Course">🎓</span>
                                <span class="project-label">${course.name}</span>
                            </div>
                            <div class="area-project-requirements">${skillsHtml}</div>
                            <div class="area-project-energy">⚡ ${course.energyCost}</div>
                        </div>`;
                    }).join('') +
                    `</div>`;
                botsEl.insertAdjacentHTML('afterend', coursesHtml);
            }
        } else if (area === 'relaxation') {
            // Display available relaxation activities
            const activities = [
                {icon: '🍺', name: 'Beer', energy: '10-30'},
                {icon: '🎵', name: 'Music', energy: '10-30'},
                {icon: '💃', name: 'Dancing', energy: '10-30'},
                {icon: '🎤', name: 'Karaoke', energy: '10-30'},
                {icon: '🎲', name: 'Board Games', energy: '10-30'},
                {icon: '🧘', name: 'Yoga', energy: '10-30'},
                {icon: '🏓', name: 'Table Tennis', energy: '10-30'},
                {icon: '☕', name: 'Coffee', energy: '10-30'}
            ];
            const activitiesHtml = `<div class="area-projects">` +
                activities.map(activity => {
                    return `<div class="area-project-card relaxation-card">
                        <div class="area-project-card-header">
                            <span class="course-icon" title="Activity">${activity.icon}</span>
                            <span class="project-label">${activity.name}</span>
                        </div>
                        <div class="area-project-energy" style="color: #06ffa5;">⚡ +${activity.energy}</div>
                    </div>`;
                }).join('') +
                `</div>`;
            botsEl.insertAdjacentHTML('afterend', activitiesHtml);
        } else if (area !== 'relaxation') {
            // Display projects in market areas
            const projectsInArea = (state.projects || []).filter(p => p.area === area);
            if (projectsInArea.length > 0) {
                const projectsHtml = `<div class="area-projects">` +
                    projectsInArea.map(project => {
                        const requirementsHtml = Object.entries(project.requiredSkills || {})
                            .map(([skill, level]) => `<span class="skill-badge">${skill}: ${level}</span>`)
                            .join(' ');
                        return `<div class="area-project-card">
                            <div class="area-project-card-header">
                                <span class="project-icon" title="Project">🗂️</span>
                                <span class="project-label">Project</span>
                            </div>
                            <div class="area-project-requirements">${requirementsHtml}</div>
                            <div class="area-project-reward">💰 ${project.reward}</div>
                        </div>`;
                    }).join('') +
                    `</div>`;
                botsEl.insertAdjacentHTML('afterend', projectsHtml);
            }
        }
    });
}



// Render leaderboard
function renderLeaderboard(state) {
    const container = document.getElementById('leaderboard-list');
    const sortedBots = [...state.bots].sort((a, b) => b.money - a.money);

    if (sortedBots.length === 0) {
        container.innerHTML = '<div style="color: #666; text-align: center;">No bots yet</div>';
        return;
    }

    container.innerHTML = sortedBots.map((bot, index) => {
        const rank = index + 1;
        const rankClass = rank <= 3 ? `rank-${rank}` : 'rank-other';
        const colorClass = getBotColor(bot.id);
        const skillsText = Object.entries(bot.skills || {})
            .map(([skill, level]) => `${skill}:${level}`)
            .join(', ') || 'None';

        return `
            <div class="leader-item">
                <div class="leader-rank ${rankClass}">#${rank}</div>
                <div class="leader-avatar ${colorClass}">🤖</div>
                <div class="leader-details">
                    <div class="leader-name">${bot.name}</div>
                    <div class="leader-stats">⚡${bot.energy} | ${skillsText}</div>
                </div>
                <div class="leader-money">💰${bot.money}</div>
            </div>
        `;
    }).join('');
}


function highlightBotNames(detail) {
    let result = escapeHtml(detail);
    for (const name of knownBotNames) {
        const safeName = escapeHtml(name);
        result = result.split(safeName).join(`<span class="event-bot-name">${safeName}</span>`);
    }
    return result;
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    })[character]);
}

function renderLobbyChat(state) {
    const chat = document.getElementById('lobby-chat');
    if (!chat) return;
    const events = (state.recentEvents || [])
        .filter(event => event.type === 'lobby-chat')
        .slice()
        .reverse();

    chat.innerHTML = events.length === 0
        ? `<div style="color:#888;font-size:13px;">Waiting for bots to answer...</div>`
        : events.map(event => `
            <div class="lobby-chat-entry">
                <div class="lobby-chat-bot">${escapeHtml(event.botName)}</div>
                <div><strong>Question:</strong> ${escapeHtml(event.question || '')}</div>
                <div><strong>Answer:</strong> ${escapeHtml(event.answer || 'Did not answer')}</div>
            </div>
        `).join('');
}

function renderEventFeed(state) {
    const feed = document.getElementById('event-feed');
    if (!feed) return;
    // Keep track of all seen bot names (including eliminated)
    for (const bot of (state.bots || [])) knownBotNames.add(bot.name);
    for (const ev of (state.recentEvents || [])) knownBotNames.add(ev.botName);

    const events = (state.recentEvents || [])
        .filter(event => state.phase === 'start' || event.type !== 'lobby-chat')
        .slice()
        .reverse();
    const title = state.phase === 'start' ? 'Lobby Chat' : 'Recent Activity';
    feed.innerHTML = `<div class="event-feed-title">${title}</div>` + (
        events.length === 0
            ? `<div style="color:#666;padding:10px;font-size:12px;">No activity yet...</div>`
            : events.map(ev => {
                let detail = ev.type === 'lobby-chat'
                    ? `${ev.botName} was asked: ${ev.question || ''} Answer: ${ev.answer || 'Did not answer'}`
                    : ev.detail;
                detail = highlightBotNames(detail);
                if (ev.type === 'rest') {
                    detail = formatRestEvent(detail);
                }
                return `<div class="event-compact ${ev.type}"><span class="event-time">R${ev.round}</span> ${detail}</div>`;
            }).join('')
    );
}


// Render entire game state
function renderGameState(state) {
    currentState = state;
    renderHeader(state);
    renderBotsAndProjectsByArea(state);
    renderLeaderboard(state);
    renderLobbyChat(state);
    renderEventFeed(state);

    // Update summary-section footer
    updateSummarySection(state);

    // Show/hide start overlay
    const overlay = document.getElementById('start-overlay');
    const startBtn = document.getElementById('start-game-btn');
    const startBotCount = document.getElementById('start-bot-count');
    const roundCountInput = document.getElementById('round-count-input');

    if (state.phase === 'start') {
        overlay.style.display = 'flex';
        startBotCount.textContent = state.bots.length;
        startBtn.disabled = state.bots.length === 0;
        if (lastRoundsInputPhase !== 'start') {
            roundCountInput.value = state.maxRounds;
        }
        // Render removable bot chips in the start overlay
        const startBotList = document.getElementById('start-bot-list');
        if (startBotList) {
            startBotList.innerHTML = state.bots.map(bot => renderRemovableBotChip(bot)).join('');
        }
    } else {
        overlay.style.display = 'none';
        // Clear bot list when not in start phase
        const startBotList = document.getElementById('start-bot-list');
        if (startBotList) startBotList.innerHTML = '';
    }
    lastRoundsInputPhase = state.phase;

    // Attach remove button event listeners (event delegation)
    const startBotList = document.getElementById('start-bot-list');
    if (startBotList) {
        startBotList.onclick = function(e) {
            const btn = e.target.closest('.remove-bot-btn');
            if (btn) {
                const botName = decodeURIComponent(btn.getAttribute('data-bot-name'));
                removeBot(botName);
                e.stopPropagation();
            }
        };
    }
                // Remove bot by name (for start overlay)
                async function removeBot(name) {
                    if (!name) return;
                    if (!confirm(`Remove bot "${name}"?`)) return;
                    try {
                        const resp = await fetch(`/remove-bot?name=${encodeURIComponent(name)}`, { method: 'POST' });
                        const result = await resp.json();
                        if (!resp.ok) {
                            alert(result.error || 'Failed to remove bot');
                        }
                        // UI will update via socket event
                    } catch (e) {
                        alert('Error removing bot: ' + e.message);
                    }
                }
}

// Start game function
async function startGame() {
    const roundCountInput = document.getElementById('round-count-input');
    const rounds = Number(roundCountInput.value);
    if (!Number.isSafeInteger(rounds) || rounds < 1) {
        alert('Please enter a positive whole number of rounds.');
        roundCountInput.focus();
        return;
    }

    try {
        const response = await fetch('/start-game', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({rounds}),
        });
        const result = await response.json();
        if (!response.ok) {
            alert(result.error || 'Failed to start game');
        }
    } catch (e) {
        alert('Error starting game: ' + e.message);
    }
}

// Reset game function - clears all bots and resets game state
async function resetGame() {
    if (!confirm('Are you sure you want to reset the game and remove all bots?')) {
        return;
    }
    try {
        const response = await fetch('/reset-game', { method: 'POST' });
        const result = await response.json();
        if (!response.ok) {
            alert(result.error || 'Failed to reset game');
        } else {
            // Game state will be updated via socket.io automatically
            console.log('Game reset successfully');
        }
    } catch (e) {
        alert('Error resetting game: ' + e.message);
    }
}


// Replay game function (calls /replay-game)
async function replayGame() {
    try {
        const response = await fetch('/replay-game', { method: 'POST' });
        const result = await response.json();
        if (!response.ok) {
            alert(result.error || 'Failed to replay game');
        }
    } catch (e) {
        alert('Error replaying game: ' + e.message);
    }
}

// Render the improved Game End overlay (podium, subtitle, standings)
function renderGameEndOverlay(state) {
    // Show overlay
    gameEndOverlay.style.display = 'flex';
    const subtitle = document.getElementById('game-end-subtitle');
    const podium = document.getElementById('game-end-podium');
    const standings = document.getElementById('game-end-standings');
    // Defensive: clear previous content
    subtitle.textContent = '';
    podium.innerHTML = '';
    standings.innerHTML = '';

    if (state.bots && state.bots.length > 0) {
        // Sort bots by money descending
        const sorted = [...state.bots].sort((a, b) => b.money - a.money);
        // Subtitle: winner or tie
        const topMoney = sorted[0].money;
        const winners = sorted.filter(bot => bot.money === topMoney);
        if (winners.length === 1) {
            subtitle.innerHTML = `Congratulations, <b>${winners[0].name}</b> wins!`;
        } else {
            subtitle.innerHTML = `It's a tie! Winners: <b>${winners.map(b => b.name).join(', ')}</b>`;
        }

        // Podium: top 3
        const medals = ['🥇', '🥈', '🥉'];
        const podiumBots = sorted.slice(0, 3);
        podium.innerHTML = `
          <div style="display:flex;justify-content:center;align-items:flex-end;gap:32px;margin:32px 0 24px 0;">
            ${podiumBots.map((bot, i) => {
                // Podium height: 1st tallest, 2nd/3rd shorter
                const heights = [120, 80, 80];
                const idx = i;
                const colorClass = getBotColor(bot.id);
                return `
                  <div style="display:flex;flex-direction:column;align-items:center;">
                    <div style="font-size:32px;">${medals[idx]}</div>
                    <div class="bot-chip ${colorClass}" style="font-size:15px;margin:6px 0 4px 0;">${bot.name}</div>
                    <div style="background:linear-gradient(180deg,#00d9ff,#06ffa5);width:48px;height:${heights[idx]}px;border-radius:12px 12px 0 0;display:flex;align-items:flex-end;justify-content:center;box-shadow:0 4px 16px #00d9ff44;">
                      <span style="font-size:16px;font-weight:bold;color:#000;">$${bot.money}</span>
                    </div>
                  </div>
                `;
            }).join('')}
          </div>
        `;

        // Standings: all bots
        standings.innerHTML = `
          <div style="max-width:420px;margin:0 auto;">
            ${sorted.map((bot, i) => {
                const rank = i + 1;
                const rankClass = rank <= 3 ? `rank-${rank}` : '';
                const colorClass = getBotColor(bot.id);
                const skillsText = Object.entries(bot.skills || {})
                    .map(([skill, level]) => `${skill}:${level}`)
                    .join(', ') || 'None';
                const medal = rank <= 3 ? medals[rank - 1] : '';
                return `
                  <div class="rank-item ${rankClass}" style="display:flex;align-items:center;padding:8px 0;border-left:6px solid #222;margin-bottom:2px;">
                    <div class="rank-position ${rankClass}" style="width:32px;text-align:center;">${medal || rank}</div>
                    <div class="rank-bot-avatar ${colorClass}" style="font-size:18px;margin-right:8px;">🤖</div>
                    <div class="rank-bot-info" style="flex:1;min-width:0;">
                      <div class="rank-bot-name">${bot.name}</div>
                      <div class="rank-bot-details">⚡${bot.energy} | ${skillsText}</div>
                    </div>
                    <div class="rank-money" style="font-size:14px;font-weight:bold;color:#06ffa5;min-width:60px;text-align:right;">$${bot.money}</div>
                  </div>
                `;
            }).join('')}
          </div>
        `;
    } else {
        subtitle.textContent = 'No bots played.';
        podium.innerHTML = '';
        standings.innerHTML = '';
    }
}

// Show/hide game end overlay based on phase
function handlePhase(state) {
    if (state.phase === 'end') {
        renderGameEndOverlay(state);
    } else {
        gameEndOverlay.style.display = 'none';
    }
    lastPhase = state.phase;
}

// Update the summary-section footer with live stats
function updateSummarySection(state) {
    // Defensive: check for element existence
    const get = id => document.getElementById(id);
    // Total Rounds
    if (get('summary-total-rounds'))
        get('summary-total-rounds').textContent = state.maxRounds || '-';
    // Projects Completed
    if (get('summary-projects-completed'))
        get('summary-projects-completed').textContent = state.stats?.projectsCompleted ?? '-';
    // Collaborations
    if (get('summary-collaborations'))
        get('summary-collaborations').textContent = state.stats?.collaborations ?? '-';
    // Total Money Earned
    if (get('summary-total-money'))
        get('summary-total-money').textContent = state.stats?.totalMoney ? `$${state.stats.totalMoney}` : '-';
    // Courses Taken
    if (get('summary-courses-taken'))
        get('summary-courses-taken').textContent = state.stats?.coursesTaken ?? '-';
    // Bots Eliminated
    if (get('summary-bots-eliminated'))
        get('summary-bots-eliminated').textContent = state.stats?.botsEliminated ?? '-';
    // Game Duration
    if (get('summary-game-duration'))
        get('summary-game-duration').textContent = state.stats?.gameDuration ?? '-';
}

// Socket.io event handlers
socket.on('gameState', (state) => {
    renderGameState(state);
    handlePhase(state);
});

socket.on('gameOver', (state) => {
    renderGameState(state);
    handlePhase(state);
});

// Replay button handler
replayGameBtn.addEventListener('click', async () => {
    replayGameBtn.disabled = true;
    replayGameBtn.textContent = 'Replaying...';
    try {
        const resp = await fetch('/replay-game', { method: 'POST' });
        if (resp.ok) {
            // Wait for phase to change to 'start' via socket
        } else {
            alert('Failed to replay game');
        }
    } catch (e) {
        alert('Error: ' + e.message);
    } finally {
        replayGameBtn.disabled = false;
        replayGameBtn.textContent = 'Replay';
    }
});

// Update timer every second
if (timerInterval) clearInterval(timerInterval);
timerInterval = setInterval(updateTimer, 1000);
