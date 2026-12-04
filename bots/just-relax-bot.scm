;; This example demonstrates lobby chat and basic relaxation behavior.
;; `let` gives the current area a name. `cond` checks its clauses in order
;; and returns the action from the first matching clause.
(let ((my-area (area (self state))))
  (cond
    ((string=? (game-phase state) "start")
     ;; `random-integer 4` chooses an index from 0 to 3; `list-ref` gets that
     ;; answer from the list, so this bot varies its lobby response.
     (chat (list-ref
            '("I would listen first, check the facts, and agree practical next steps with the client."
              "I would clarify the client's goals, validate assumptions with data, and track measurable outcomes."
              "I would compare options by impact, feasibility, and risk, then explain the trade-offs clearly."
              "I would identify the root cause with the client, test the evidence, and agree on a practical next step.")
            (random-integer 4))))
    ;; Rest here, otherwise move to relaxation.
    ((string=? my-area "relaxation")
     (rest))
    (else
     (move "relaxation"))))
