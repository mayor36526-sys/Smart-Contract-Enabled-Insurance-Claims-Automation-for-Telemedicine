(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-CLAIM-ID u101)
(define-constant ERR-INVALID-SESSION-ID u102)
(define-constant ERR-INVALID-POLICY-ID u103)
(define-constant ERR-INVALID-TIMESTAMP u104)
(define-constant ERR-CLAIM-ALREADY-VERIFIED u105)
(define-constant ERR-SESSION-NOT-FOUND u106)
(define-constant ERR-POLICY-NOT-FOUND u107)
(define-constant ERR-CLAIM-AMOUNT-EXCEEDS-COVERAGE u108)
(define-constant ERR-INVALID-DIAGNOSIS-CODE u109)
(define-constant ERR-ORACLE-VALIDATION-FAILED u110)
(define-constant ERR-INVALID-PROVIDER u111)
(define-constant ERR-INVALID-PATIENT u112)
(define-constant ERR-CLAIM-EXPIRED u113)
(define-constant ERR-INVALID-STATUS u114)
(define-constant ERR-INVALID-SERVICE-CODE u115)
(define-constant ERR-MISSING-ORACLE-RESPONSE u116)
(define-constant ERR-INVALID-CLAIM-TYPE u117)
(define-constant ERR-INSUFFICIENT-DATA u118)
(define-constant ERR-VERIFICATION-THRESHOLD-NOT-MET u119)
(define-constant ERR-INVALID-AMOUNT u120)
(define-constant ERR-POLICY-EXPIRED u121)
(define-constant ERR-SESSION-MISMATCH u122)
(define-constant ERR-PROVIDER-NOT-VERIFIED u123)
(define-constant ERR-PATIENT-NOT-COVERED u124)
(define-constant ERR-CLAIM-DENIED u125)

(define-data-var oracle-contract principal tx-sender)
(define-data-var verification-threshold uint u75)
(define-data-var max-claim-amount uint u1000000)
(define-data-var claim-expiry-duration uint u2592000)

(define-map claims
  uint
  {
    session-id: uint,
    policy-id: uint,
    claim-amount: uint,
    timestamp: uint,
    claimant: principal,
    provider: principal,
    diagnosis-code: (string-ascii 10),
    service-code: (string-ascii 10),
    status: (string-ascii 20),
    verified: bool,
    oracle-response: (optional bool),
    claim-type: (string-ascii 20)
  }
)

(define-map claim-verifications
  uint
  {
    score: uint,
    verifier: principal,
    timestamp: uint
  }
)

(define-trait session-recorder-trait
  (
    (get-session (uint) (response {duration: uint, participants: (list 2 principal), notes-hash: (buff 32), timestamp: uint} uint))
  )
)

(define-trait policy-management-trait
  (
    (get-policy (uint) (response {coverage: uint, expiry: uint, covered-services: (list 10 (string-ascii 10)), insured: principal} uint))
  )
)

(define-trait oracle-trait
  (
    (validate-diagnosis ((string-ascii 10) principal principal) (response bool uint))
  )
)

(define-read-only (get-claim (id uint))
  (map-get? claims id)
)

(define-read-only (get-claim-verification (id uint))
  (map-get? claim-verifications id)
)

(define-private (validate-claim-id (id uint))
  (if (> id u0)
    (ok true)
    (err ERR-INVALID-CLAIM-ID))
)

(define-private (validate-session-id (id uint))
  (if (> id u0)
    (ok true)
    (err ERR-INVALID-SESSION-ID))
)

(define-private (validate-policy-id (id uint))
  (if (> id u0)
    (ok true)
    (err ERR-INVALID-POLICY-ID))
)

(define-private (validate-amount (amount uint))
  (if (and (> amount u0) (<= amount (var-get max-claim-amount)))
    (ok true)
    (err ERR-INVALID-AMOUNT))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
    (ok true)
    (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-diagnosis-code (code (string-ascii 10)))
  (if (> (len code) u0)
    (ok true)
    (err ERR-INVALID-DIAGNOSIS-CODE))
)

(define-private (validate-service-code (code (string-ascii 10)))
  (if (> (len code) u0)
    (ok true)
    (err ERR-INVALID-SERVICE-CODE))
)

(define-private (validate-claim-type (typ (string-ascii 20)))
  (if (or (is-eq typ "consultation") (is-eq typ "prescription") (is-eq typ "follow-up"))
    (ok true)
    (err ERR-INVALID-CLAIM-TYPE))
)

(define-private (validate-status (status (string-ascii 20)))
  (if (or (is-eq status "pending") (is-eq status "verified") (is-eq status "denied"))
    (ok true)
    (err ERR-INVALID-STATUS))
)

(define-private (is-authorized (caller principal))
  (if (or (is-eq caller tx-sender) (is-eq caller (var-get oracle-contract)))
    (ok true)
    (err ERR-NOT-AUTHORIZED))
)

(define-public (set-oracle-contract (new-oracle principal))
  (begin
    (try! (is-authorized tx-sender))
    (var-set oracle-contract new-oracle)
    (ok true)
  )
)

(define-public (set-verification-threshold (new-threshold uint))
  (begin
    (try! (is-authorized tx-sender))
    (asserts! (and (>= new-threshold u50) (<= new-threshold u100)) (err ERR-VERIFICATION-THRESHOLD-NOT-MET))
    (var-set verification-threshold new-threshold)
    (ok true)
  )
)

(define-public (set-max-claim-amount (new-max uint))
  (begin
    (try! (is-authorized tx-sender))
    (asserts! (> new-max u0) (err ERR-INVALID-AMOUNT))
    (var-set max-claim-amount new-max)
    (ok true)
  )
)

(define-public (set-claim-expiry-duration (new-duration uint))
  (begin
    (try! (is-authorized tx-sender))
    (asserts! (> new-duration u0) (err ERR-INVALID-TIMESTAMP))
    (var-set claim-expiry-duration new-duration)
    (ok true)
  )
)

(define-public (submit-claim-for-verification
  (claim-id uint)
  (session-id uint)
  (policy-id uint)
  (claim-amount uint)
  (diagnosis-code (string-ascii 10))
  (service-code (string-ascii 10))
  (claim-type (string-ascii 20))
  (provider principal))
  (let ((current-time block-height))
    (try! (validate-claim-id claim-id))
    (try! (validate-session-id session-id))
    (try! (validate-policy-id policy-id))
    (try! (validate-amount claim-amount))
    (try! (validate-diagnosis-code diagnosis-code))
    (try! (validate-service-code service-code))
    (try! (validate-claim-type claim-type))
    (asserts! (is-none (map-get? claims claim-id)) (err ERR-CLAIM-ALREADY-VERIFIED))
    (map-set claims claim-id
      {
        session-id: session-id,
        policy-id: policy-id,
        claim-amount: claim-amount,
        timestamp: current-time,
        claimant: tx-sender,
        provider: provider,
        diagnosis-code: diagnosis-code,
        service-code: service-code,
        status: "pending",
        verified: false,
        oracle-response: none,
        claim-type: claim-type
      }
    )
    (print { event: "claim-submitted", id: claim-id })
    (ok claim-id)
  )
)

(define-public (verify-claim
  (claim-id uint)
  (session-recorder <session-recorder-trait>)
  (policy-management <policy-management-trait>)
  (oracle <oracle-trait>))
  (let ((claim-opt (map-get? claims claim-id))
        (current-time block-height))
    (match claim-opt claim
      (begin
        (asserts! (not (get verified claim)) (err ERR-CLAIM-ALREADY-VERIFIED))
        (asserts! (< (- current-time (get timestamp claim)) (var-get claim-expiry-duration)) (err ERR-CLAIM-EXPIRED))
        (let ((session-res (contract-call? session-recorder get-session (get session-id claim))))
          (asserts! (is-ok session-res) (err ERR-SESSION-NOT-FOUND))
          (let ((session (unwrap! session-res (err ERR-SESSION-NOT-FOUND))))
            (asserts! (is-some (index-of? (get participants session) (get claimant claim))) (err ERR-PATIENT-NOT-COVERED))
            (asserts! (is-some (index-of? (get participants session) (get provider claim))) (err ERR-PROVIDER-NOT-VERIFIED))
            (let ((policy-res (contract-call? policy-management get-policy (get policy-id claim))))
              (asserts! (is-ok policy-res) (err ERR-POLICY-NOT-FOUND))
              (let ((policy (unwrap! policy-res (err ERR-POLICY-NOT-FOUND))))
                (asserts! (is-eq (get insured policy) (get claimant claim)) (err ERR-PATIENT-NOT-COVERED))
                (asserts! (> (get expiry policy) current-time) (err ERR-POLICY-EXPIRED))
                (asserts! (<= (get claim-amount claim) (get coverage policy)) (err ERR-CLAIM-AMOUNT-EXCEEDS-COVERAGE))
                (asserts! (is-some (index-of? (get covered-services policy) (get service-code claim))) (err ERR-INVALID-SERVICE-CODE))
                (let ((oracle-res (contract-call? oracle validate-diagnosis (get diagnosis-code claim) (get claimant claim) (get provider claim))))
                  (asserts! (is-ok oracle-res) (err ERR-MISSING-ORACLE-RESPONSE))
                  (let ((oracle-valid (unwrap! oracle-res (err ERR-MISSING-ORACLE-RESPONSE))))
                    (asserts! oracle-valid (err ERR-ORACLE-VALIDATION-FAILED))
                    (map-set claims claim-id (merge claim { verified: true, status: "verified", oracle-response: (some true) }))
                    (map-set claim-verifications claim-id { score: u100, verifier: tx-sender, timestamp: current-time })
                    (print { event: "claim-verified", id: claim-id })
                    (ok true))))))))
      (err ERR-INVALID-CLAIM-ID))))

(define-public (deny-claim (claim-id uint) (reason (string-ascii 100)))
  (let ((claim-opt (map-get? claims claim-id)))
    (match claim-opt claim
      (begin
        (try! (is-authorized tx-sender))
        (asserts! (not (get verified claim)) (err ERR-CLAIM-ALREADY-VERIFIED))
        (map-set claims claim-id (merge claim { verified: false, status: "denied" }))
        (print { event: "claim-denied", id: claim-id, reason: reason })
        (ok true))
      (err ERR-INVALID-CLAIM-ID))))

(define-public (get-claim-status (claim-id uint))
  (let ((claim (get-claim claim-id)))
    (match claim c (ok (get status c)) (err ERR-INVALID-CLAIM-ID))))

(define-public (is-claim-verified (claim-id uint))
  (let ((claim (get-claim claim-id)))
    (match claim c (ok (get verified c)) (err ERR-INVALID-CLAIM-ID))))