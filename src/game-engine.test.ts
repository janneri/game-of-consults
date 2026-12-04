jest.mock('uuid', () => ({v4: () => 'test-bot-id'}));

import {BotInterpreter} from './bot-interpreter';
import {LOBBY_QUESTIONS} from './constants';
import {GameEngine} from './game-engine';

describe('GameEngine lobby questions', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('asks a registered bot a consulting question and records its chat answer', async () => {
        const run = jest.spyOn(BotInterpreter.prototype, 'run')
            .mockResolvedValue({type: 'chat', message: 'I would validate the assumptions.'});
        const game = new GameEngine();

        game.registerBot({name: 'Consultant', code: '(rest)'});
        await new Promise<void>(resolve => setImmediate(resolve));

        expect(run).toHaveBeenCalledTimes(1);
        expect(run.mock.calls[0][1].lobbyQuestion).toBe(LOBBY_QUESTIONS[0]);
        expect(game.getState().recentEvents).toContainEqual(expect.objectContaining({
            type: 'lobby-chat',
            botName: 'Consultant',
            question: LOBBY_QUESTIONS[0],
            answer: 'I would validate the assumptions.',
        }));
    });

    it('records Did not answer when the bot does not return chat', async () => {
        jest.spyOn(BotInterpreter.prototype, 'run').mockResolvedValue({type: 'rest'});
        const game = new GameEngine();

        game.registerBot({name: 'QuietBot', code: '(rest)'});
        await new Promise<void>(resolve => setImmediate(resolve));

        expect(game.getState().recentEvents).toContainEqual(expect.objectContaining({
            type: 'lobby-chat',
            botName: 'QuietBot',
            question: LOBBY_QUESTIONS[0],
            answer: 'Did not answer',
        }));
    });

    it('uses the requested round count when starting', () => {
        jest.spyOn(BotInterpreter.prototype, 'run')
            .mockResolvedValue({type: 'chat', message: 'Ready to advise.'});
        const game = new GameEngine();

        game.registerBot({name: 'Consultant', code: '(rest)'});
        expect(game.startGame(7)).toBe(true);
        expect(game.getState().maxRounds).toBe(7);
        game.resetGame();
    });

    it('rejects a non-positive or fractional round count', () => {
        jest.spyOn(BotInterpreter.prototype, 'run')
            .mockResolvedValue({type: 'chat', message: 'Ready to advise.'});
        const game = new GameEngine();
        game.registerBot({name: 'Consultant', code: '(rest)'});

        expect(game.startGame(0)).toBe(false);
        expect(game.startGame(1.5)).toBe(false);
        expect(game.getState().phase).toBe('start');
    });

    it('includes the bot name in invalid activity events', async () => {
        jest.spyOn(BotInterpreter.prototype, 'run')
            .mockResolvedValueOnce({type: 'chat', message: 'Ready to advise.'})
            .mockResolvedValue({type: 'invalid', reason: 'unbound symbol: game-phase'});
        const game = new GameEngine();

        game.registerBot({name: 'Janne1', code: '(rest)'});
        await new Promise<void>(resolve => setImmediate(resolve));
        expect(game.startGame()).toBe(true);

        await new Promise<void>(resolve => setTimeout(resolve, 20));
        expect(game.getState().recentEvents).toContainEqual(expect.objectContaining({
            type: 'invalid',
            botName: 'Janne1',
            detail: 'Janne1: unbound symbol: game-phase',
        }));
        game.resetGame();
    });
});
