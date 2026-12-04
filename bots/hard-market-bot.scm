;; Prioritize hard-market projects by reward, offering the most valuable one
;; this bot can already do. This example does not study.
(let* ((me (self state))
       (my-area (area me))
       ;; `sort` puts higher rewards first. The comparator reads each project's
       ;; reward from its association list; `find` then picks the first match.
       (ranked-projects (sort (projects state)
                              (lambda (left right)
                                (> (cdr (assoc 'reward left))
                                   (cdr (assoc 'reward right))))))
       (project (find (lambda (p)
                        (and (string=? (project-area p) "hard-market")
                             (has-enough-skills me p)))
                      ranked-projects)))
  (cond
    ((string=? (game-phase state) "start")
     (chat "I would test the root cause with evidence, align stakeholders, and track measurable outcomes."))
    (project
     (if (string=? my-area "hard-market")
         (offer-project (project-id project))
         (move "hard-market")))
    ((string=? my-area "hard-market")
     (rest))
    (else
     (move "hard-market"))))
