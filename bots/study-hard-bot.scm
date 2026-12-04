;; Goal: learn skills required by available projects. Choose a project this
;; bot cannot yet do, then find an offered course that teaches a missing skill.
;; The server supplies `state`; `self` selects this bot from it. `let*` binds
;; names in order, so later values can use earlier ones.
(let* ((me (self state))
       (my-area (area me))
       ;; `find` returns the first match or #f. This `lambda` tests each project.
       (target-project (find (lambda (project)
                               (not (has-enough-skills me project)))
                             (projects state)))
       ;; Project data is an association list. `assoc` finds a key and `cdr`
       ;; gets its value; requirements are pairs such as (python . 1).
       (requirements (if target-project
                         (cdr (assoc 'requiredSkills target-project))
                         '()))
       (available-courses (courses state))
       ;; Requirement pairs hold a skill symbol and needed level. `skill`
       ;; gets this bot's level; `course-skills` lists the skill symbols taught.
       ;; The inner `find` checks for a needed skill this bot lacks and the
       ;; outer `find` picks the first available course that teaches one.
       (course (find (lambda (candidate)
                       (find (lambda (requirement)
                               (and (< (skill me (car requirement))
                                       (cdr requirement))
                                    (assoc (car requirement)
                                           (course-skills candidate))))
                             requirements))
                     available-courses)))
  ;; `cond` checks cases in order. Answer in the lobby, then move to education
  ;; before using `study`, which takes a course ID.
  (cond
    ((string=? (game-phase state) "start")
     (chat "I would build expertise by choosing a focused learning goal and measuring progress."))
    ((not (string=? my-area "education"))
     (move "education"))
    (course
     (study (course-id course)))
    ;; No available course teaches a skill needed by the selected project.
    (else
     (move "education"))))
