import {Compiler, Parser} from 'biwascheme';
import {Worker} from 'node:worker_threads';
import {GameState, BotAction} from './types';

// BiwaScheme evaluation is synchronous, so run bot code off the server event loop.
const BOT_WORKER_SOURCE = `
const { parentPort, workerData } = require('node:worker_threads');
const { Interpreter } = require('biwascheme');

function toPlainValue(value) {
    if (value && typeof value.to_array === 'function') {
        value = value.to_array();
    } else if (value && value.car !== undefined && value.cdr !== undefined) {
        const items = [];
        while (value && value.car !== undefined) {
            items.push(value.car);
            value = value.cdr;
            if (value === null || value === undefined || (typeof value === 'object' && Object.keys(value).length === 0)) break;
        }
        value = items;
    }

    if (Array.isArray(value)) return value.map(toPlainValue);
    if (value && typeof value === 'object' && typeof value.name === 'string') return {name: value.name};
    if (value === undefined || typeof value === 'function' || typeof value === 'symbol') return null;
    return value;
}

function sendError(error) {
    parentPort.postMessage({error: error && error.message ? error.message : String(error)});
    parentPort.close();
}

const interpreter = new Interpreter(sendError);
interpreter.evaluate(workerData.helpersCode, () => {
    interpreter.evaluate(workerData.stateDefine, () => {
        interpreter.evaluate(workerData.code, value => {
            parentPort.postMessage({value: toPlainValue(value)});
            parentPort.close();
        });
    });
});
`;

export class BotInterpreter {
    // Dangerous function patterns (regex to match actual function calls)
    // Order matters - more specific patterns first
    private readonly DANGEROUS_PATTERNS = [
        { pattern: /\bchild_process\b/, name: 'child_process' },
        { pattern: /\brequire\s*\(/, name: 'require' },
        { pattern: /\bimport\s+/, name: 'import' },
        { pattern: /\bprocess\./, name: 'process.' },
        { pattern: /\b__dirname\b/, name: '__dirname' },
        { pattern: /\b__filename\b/, name: '__filename' },
        { pattern: /\bBuffer\b/, name: 'Buffer' },
        { pattern: /\bglobal\./, name: 'global.' },
        { pattern: /\bfetch\b/, name: 'fetch' },
        { pattern: /\bXMLHttpRequest\b/, name: 'XMLHttpRequest' },
        { pattern: /\bhttp\b/, name: 'http' },
        { pattern: /\bhttps\b/, name: 'https' },
        { pattern: /\bnet\./, name: 'net.' },
        { pattern: /\bfs\./, name: 'fs.' },
        { pattern: /\breadFile/, name: 'readFile' },
        { pattern: /\bwriteFile/, name: 'writeFile' },
        { pattern: /\bunlink/, name: 'unlink' },
        { pattern: /\bFunction\s*\(/, name: 'Function' },
        { pattern: /\beval\s*\(/, name: 'eval' },
        { pattern: /\bsetTimeout\b/, name: 'setTimeout' },
        { pattern: /\bsetInterval\b/, name: 'setInterval' },
        // BiwaScheme JavaScript interop - check these last
        { pattern: /\(js-eval\b/, name: 'js-eval' },
        { pattern: /\(js-load\b/, name: 'js-load' },
        { pattern: /\(js-invoke\b/, name: 'js-invoke' },
        { pattern: /\(js-call\b/, name: 'js-call' },
        { pattern: /\(js-new\b/, name: 'js-new' },
        { pattern: /\(load\b/, name: 'load' },
    ];

    // Validate bot code for dangerous patterns
    private validateBotCode(code: string): { valid: boolean; reason?: string } {
        // Check for dangerous patterns using regex
        for (const { pattern, name } of this.DANGEROUS_PATTERNS) {
            if (pattern.test(code)) {
                return {
                    valid: false,
                    reason: `Forbidden function/pattern detected: ${name}. Bot code cannot access JavaScript or system functions.`
                };
            }
        }
        return { valid: true };
    }

    validateCode(code: string): {valid: boolean; reason?: string} {
        const patternValidation = this.validateBotCode(code);
        if (!patternValidation.valid) {
            return patternValidation;
        }

        try {
            const expressions = Parser.parse(code);
            if (expressions.length === 0) {
                return {valid: false, reason: 'Bot code must contain at least one Scheme expression.'};
            }

            for (const expression of expressions) {
                new Compiler().run(Compiler.expand(expression));
            }
        } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            return {valid: false, reason: `Invalid Scheme syntax: ${detail}`};
        }

        return {valid: true};
    }

    // Helper functions code to inject into the environment
    private getHelperFunctions(): string {
        return `
;; Built-in helper functions provided by the game server

;; Security: Override dangerous BiwaScheme functions
(define (js-eval . args)
  (error "js-eval is disabled for security reasons"))

(define (js-load . args)
  (error "js-load is disabled for security reasons"))

(define (js-invoke . args)
  (error "js-invoke is disabled for security reasons"))

(define (js-call . args)
  (error "js-call is disabled for security reasons"))

(define (js-new . args)
  (error "js-new is disabled for security reasons"))

;; Player Access Functions
(define (self state)
  "Returns the bot object for the current bot (by name)"
  (define (find-self bots name)
    (cond
      ((null? bots) #f)
      ((string=? name (cdr (assoc 'name (car bots)))) (car bots))
      (else (find-self (cdr bots) name))))
  (find-self (cdr (assoc 'bots state)) (cdr (assoc 'currentBotName state))))

(define (energy bot)
  "Returns the energy level of a bot"
  (cdr (assoc 'energy bot)))

(define (money bot)
  "Returns the money amount of a bot"
  (cdr (assoc 'money bot)))

(define (area bot)
  "Returns the current area of a bot"
  (cdr (assoc 'area bot)))

(define (skill bot skill-name)
  "Returns the skill level for a bot, or 0 if not found"
  (let ((skills (cdr (assoc 'skills bot))))
    (let ((pair (assoc skill-name skills)))
      (if pair (cdr pair) 0))))

;; Action Functions
(define (rest)
  "Returns a rest action"
  '(rest))

(define (move area-name)
  "Returns a move action to the specified area"
  (list 'move area-name))

(define (study course-id)
  "Returns a study action for the specified course"
  (list 'study course-id))

(define (offer-project project-id)
  "Returns an offer-project action"
  (list 'offer-project project-id))

(define (chat message)
  "Returns a chat action."
  (list 'chat message))

(define (lobby-question state)
  "Returns the question assigned to this bot in the lobby, or #f outside a lobby interview."
  (let ((entry (assoc 'lobbyQuestion state)))
    (if entry (cdr entry) #f)))

(define (game-phase state)
  "Returns the current game phase: start (lobby), play, or end."
  (cdr (assoc 'phase state)))

;; Game Query Functions
(define (get-projects state)
  "Returns the list of all available projects"
  (cdr (assoc 'projects state)))

(define (get-courses state)
  "Returns the list of all available courses"
  (cdr (assoc 'courses state)))

;; List find: returns the first element in lst for which pred returns #t, or #f
(define (find pred lst)
  (cond
    ((null? lst) #f)
    ((pred (car lst)) (car lst))
    (else (find pred (cdr lst)))))

;; List filter: returns a list of elements for which pred returns #t
(define (filter pred lst)
  (cond
    ((null? lst) '())
    ((pred (car lst)) (cons (car lst) (filter pred (cdr lst))))
    (else (filter pred (cdr lst)))))

;; List sort: sorts a list using a comparison function
(define (sort lst less-than?)
  (if (or (null? lst) (null? (cdr lst)))
      lst
      (let ((pivot (car lst))
            (rest (cdr lst)))
        (append (sort (filter (lambda (x) (less-than? x pivot)) rest) less-than?)
                (list pivot)
                (sort (filter (lambda (x) (not (less-than? x pivot))) rest) less-than?)))))

;; List length
(define (length lst)
  (if (null? lst)
      0
      (+ 1 (length (cdr lst)))))

;; Project accessors
(define (project-area p) (cdr (assoc 'area p)))
(define (project-id p) (cdr (assoc 'id p)))

;; Course accessors
(define (course-id c) (cdr (assoc 'id c)))
(define (course-name c) (cdr (assoc 'name c)))
(define (course-skills c) (cdr (assoc 'skillsGained c)))
(define (course-energy-cost c) (cdr (assoc 'energyCost c)))

;; Aliases
(define (projects state) (get-projects state))
(define (courses state) (get-courses state))

;; Skill check helper
(define (has-enough-skills bot project)
  "Returns #t if bot has all required skills for the project, else #f."
  (let ((bot-skills (cdr (assoc 'skills bot)))
        (reqs (cdr (assoc 'requiredSkills project))))
    (let ((ok #t))
      (for-each (lambda (req)
                  (let* ((skill (car req)) 
                         (level (cdr req))
                         (skill-entry (assoc skill bot-skills))
                         (bot-level (if skill-entry (cdr skill-entry) 0)))
                    (if (< bot-level level)
                        (set! ok #f))))
                reqs)
      ok)))

;; Helper: find a course that teaches a specific skill
(define (find-course-for-skill state skill-name)
  (let ((cs (courses state)))
    (find (lambda (c)
            (let ((skills (course-skills c)))
              (assoc skill-name skills)))
          cs)))

`;
    }

    // Serialize a JS value to a Scheme literal string
    private toSchemeLiteral(value: any): string {
        if (value === null || value === undefined) return '#f';
        if (typeof value === 'boolean') return value ? '#t' : '#f';
        if (typeof value === 'number') return String(value);
        if (typeof value === 'string') return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
        if (Array.isArray(value)) {
            if (value.length === 0) return "'()";
            // Check if it looks like an alist entry [key, val]
            if (value.length === 2 && typeof value[0] === 'string' && !Array.isArray(value[0])) {
                return `(${value[0]} . ${this.toSchemeLiteral(value[1])})`;
            }
            // Otherwise a proper list
            return `(list ${value.map(v => this.toSchemeLiteral(v)).join(' ')})`;
        }
        return '#f';
    }

    // Serialize the full state as a Scheme (define state ...) expression
    private stateToSchemeDefine(state: GameState): string {
        const botsScheme = state.bots.map(bot => {
            const skillPairs = Object.entries(bot.skills || {})
                .map(([k, v]) => `(${k} . ${v})`).join(' ');
            const offersList = bot.offers.map(o => this.toSchemeLiteral(o)).join(' ');
            return `((id . "${bot.id}") (name . "${bot.name}") (money . ${bot.money}) (energy . ${bot.energy}) (skills . (${skillPairs})) (area . "${bot.area}") (offers . (${offersList})))`;
        });

        const projectsScheme = state.projects.map(proj => {
            const skillPairs = Object.entries(proj.requiredSkills || {})
                .map(([k, v]) => `(${k} . ${v})`).join(' ');
            const offersList = proj.offers.map(o => this.toSchemeLiteral(o)).join(' ');
            // Calculate roundsLeft dynamically
            const roundsLeft = (proj.createdAtRound + proj.dueAfterRoundsCount) - state.round;
            return `((id . "${proj.id}") (area . "${proj.area}") (requiredSkills . (${skillPairs})) (reward . ${proj.reward}) (roundsLeft . ${roundsLeft}) (offers . (${offersList})))`;
        });

        const coursesScheme = state.courses.map(course => {
            const skillPairs = Object.entries(course.skillsGained || {})
                .map(([k, v]) => `(${k} . ${v})`).join(' ');
            return `((id . "${course.id}") (name . "${course.name}") (skillsGained . (${skillPairs})) (energyCost . ${course.energyCost}))`;
        });

        const areasList = state.areas.map(a => `"${a}"`).join(' ');

        // Add currentBotName to the Scheme state if present
        const currentBotNameEntry = state.currentBotName ? `(currentBotName . "${state.currentBotName}") ` : '';
        const lobbyQuestionEntry = state.lobbyQuestion
            ? `(lobbyQuestion . ${this.toSchemeLiteral(state.lobbyQuestion)}) `
            : '';

        return `(define state '(${currentBotNameEntry}${lobbyQuestionEntry}(round . ${state.round}) (bots . (${botsScheme.join(' ')})) (projects . (${projectsScheme.join(' ')})) (courses . (${coursesScheme.join(' ')})) (areas . (${areasList})) (maxRounds . ${state.maxRounds}) (phase . "${state.phase}")))`;
    }

    // Run bot code with the game state and built-in helpers
    async run(code: string, state: GameState, botNameOrId?: string): Promise<BotAction> {
        // Validate bot code first
        const validation = this.validateCode(code);
        if (!validation.valid) {
            return { type: 'invalid', reason: validation.reason || 'Invalid bot code' };
        }

        try {
            const helpersCode = this.getHelperFunctions();
            const stateDefine = this.stateToSchemeDefine(state);
            const result = await new Promise<unknown>((resolve, reject) => {
                const worker = new Worker(BOT_WORKER_SOURCE, {
                    eval: true,
                    workerData: {helpersCode, stateDefine, code},
                    resourceLimits: {
                        maxOldGenerationSizeMb: 64,
                        maxYoungGenerationSizeMb: 16,
                        stackSizeMb: 4,
                    },
                });
                let settled = false;
                // The host-side timer can terminate this worker even if its interpreter never returns.
                const timeout = setTimeout(() => {
                    void worker.terminate();
                    finish(() => reject(new Error(
                        botNameOrId ? `${botNameOrId} timed out after 1s` : 'Timed out after 1s'
                    )));
                }, 1000);
                const finish = (callback: () => void) => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timeout);
                    callback();
                };

                worker.once('message', (message: {value?: unknown; error?: string}) => {
                    if (message.error !== undefined) {
                        finish(() => reject(new Error(message.error)));
                    } else {
                        finish(() => resolve(message.value));
                    }
                });
                worker.once('error', error => finish(() => reject(error)));
                worker.once('exit', code => {
                    if (!settled) {
                        finish(() => reject(new Error(`Bot worker exited with code ${code}`)));
                    }
                });
            });

            return this.parseAction(result);
        } catch (e: any) {
            console.error('[BotInterpreter] Exception', e); // Suppressed to avoid noisy test output
            return {type: 'invalid', reason: e.message || 'Execution error'};
        }
    }

    // Helper to convert BiwaScheme Pair to JS array
    private pairToArray(pair: any): any[] {
        const arr = [];
        while (pair && pair.car !== undefined) {
            arr.push(pair.car);
            pair = pair.cdr;
            if (pair === null || pair === undefined || (typeof pair === 'object' && Object.keys(pair).length === 0)) break;
        }
        return arr;
    }

    // Parse the action(s) returned by the bot code
    private parseAction(result: any): BotAction {
        // Convert BiwaScheme Pair to array if needed
        if (result && typeof result.to_array === 'function') {
            result = result.to_array();
        } else if (result && result.car !== undefined && result.cdr !== undefined) {
            result = this.pairToArray(result);
        }

        // If the result is a list of actions (outer list, not a single action), reject
        if (Array.isArray(result) && result.length > 0 && Array.isArray(result[0])) {
            return { type: 'invalid', reason: 'Only one action (including chat) is allowed per turn' };
        }

        // Otherwise, parse a single action
        return this.parseSingleAction(result);
    }

    // Parse a single action (internal helper)
    private parseSingleAction(result: any): BotAction {
        if (!Array.isArray(result) || result.length === 0) {
            // Bot returned a non-action value (e.g. a boolean from a helper call) — default to rest
            return {type: 'rest'};
        }

        let actionType = result[0];
        if (actionType && typeof actionType === 'object' && actionType.name) {
            actionType = actionType.name;
        } else {
            actionType = String(actionType).replace(/^'/, '');
        }

        switch (actionType) {
            case 'rest':
                return {type: 'rest'};

            case 'move':
                if (result.length < 2) {
                    return {type: 'invalid', reason: 'move requires an area argument'};
                }
                return {type: 'move', area: String(result[1])};

            case 'study':
                if (result.length < 2) {
                    return {type: 'invalid', reason: 'study requires a course id argument'};
                }
                return {type: 'study', courseId: String(result[1])};

            case 'offer-project':
                if (result.length < 2) {
                    return {type: 'invalid', reason: 'offer-project requires a project id argument'};
                }
                return {type: 'offer-project', projectId: result[1]};

            case 'chat':
                if (result.length < 2) {
                    return {type: 'invalid', reason: 'chat requires a message argument'};
                }
                return {type: 'chat', message: String(result[1])};

            default:
                return {type: 'invalid', reason: `Unknown action type: ${actionType}`};
        }
    }
}
