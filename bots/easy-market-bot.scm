;; Find an easy-market project this bot can already do, then make an offer.
;; This example does not study; it only uses skills the bot already has.
(let* ((me (self state))
       (my-energy (energy me))
       (my-area (area me))
       (project (find (lambda (p)
                        (and (string=? (project-area p) "easy-market")
                             (has-enough-skills me p)))
                      (projects state))))
  (cond
    ((string=? (game-phase state) "start")
     (chat "I would clarify the goal, check the evidence, and agree on measurable next steps."))
    ;; Below 30 energy, go to relaxation; rest there on the next turn.
    ((< my-energy 30)
     (if (string=? my-area "relaxation")
         (rest)
         (move "relaxation")))
    (project
     (if (string=? my-area "easy-market")
         (offer-project (project-id project))
         (move "easy-market")))
    ((string=? my-area "easy-market")
     (rest))
    (else
     (move "easy-market"))))
