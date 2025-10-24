/** @format */

import { describe, it, expect, beforeEach } from "vitest";
import {
  stringAsciiCV,
  uintCV,
  principalCV,
  listCV,
  tupleCV,
  optionalCV,
  boolCV,
  buffCV,
  responseOkCV,
  responseErrorCV,
} from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_CLAIM_ID = 101;
const ERR_INVALID_SESSION_ID = 102;
const ERR_INVALID_POLICY_ID = 103;
const ERR_CLAIM_ALREADY_VERIFIED = 104;
const ERR_SESSION_NOT_FOUND = 105;
const ERR_POLICY_NOT_FOUND = 106;
const ERR_INVALID_TIMESTAMP = 107;
const ERR_CLAIM_AMOUNT_EXCEEDS_COVERAGE = 108;
const ERR_INVALID_DIAGNOSIS_CODE = 109;
const ERR_ORACLE_VALIDATION_FAILED = 110;
const ERR_INVALID_PROVIDER = 111;
const ERR_INVALID_PATIENT = 112;
const ERR_CLAIM_EXPIRED = 113;
const ERR_INVALID_STATUS = 114;
const ERR_INVALID_SERVICE_CODE = 115;
const ERR_MISSING_ORACLE_RESPONSE = 116;
const ERR_INVALID_CLAIM_TYPE = 117;
const ERR_INSUFFICIENT_DATA = 118;
const ERR_VERIFICATION_THRESHOLD_NOT_MET = 119;
const ERR_INVALID_AMOUNT = 120;
const ERR_POLICY_EXPIRED = 121;
const ERR_SESSION_MISMATCH = 122;
const ERR_PROVIDER_NOT_VERIFIED = 123;
const ERR_PATIENT_NOT_COVERED = 124;
const ERR_CLAIM_DENIED = 125;

interface Claim {
  sessionId: number;
  policyId: number;
  claimAmount: number;
  timestamp: number;
  claimant: string;
  provider: string;
  diagnosisCode: string;
  serviceCode: string;
  status: string;
  verified: boolean;
  oracleResponse: boolean | null;
  claimType: string;
}

interface ClaimVerification {
  score: number;
  verifier: string;
  timestamp: number;
}

interface Result<T, E> {
  ok: boolean;
  value: T | E;
}

class MockSessionRecorder {
  sessions: Map<
    number,
    {
      duration: number;
      participants: string[];
      notesHash: Uint8Array;
      timestamp: number;
    }
  > = new Map();

  getSession(id: number): Result<any, number> {
    const session = this.sessions.get(id);
    if (!session) return { ok: false, value: ERR_SESSION_NOT_FOUND };
    return { ok: true, value: session };
  }
}

class MockPolicyManagement {
  policies: Map<
    number,
    {
      coverage: number;
      expiry: number;
      coveredServices: string[];
      insured: string;
    }
  > = new Map();

  getPolicy(id: number): Result<any, number> {
    const policy = this.policies.get(id);
    if (!policy) return { ok: false, value: ERR_POLICY_NOT_FOUND };
    return { ok: true, value: policy };
  }
}

class MockOracle {
  validateDiagnosis(
    code: string,
    claimant: string,
    provider: string
  ): Result<boolean, number> {
    return { ok: true, value: true };
  }
}

class ClaimVerifierMock {
  state: {
    oracleContract: string;
    verificationThreshold: number;
    maxClaimAmount: number;
    claimExpiryDuration: number;
    claims: Map<number, Claim>;
    claimVerifications: Map<number, ClaimVerification>;
  } = {
    oracleContract: "ST1TEST",
    verificationThreshold: 75,
    maxClaimAmount: 1000000,
    claimExpiryDuration: 2592000,
    claims: new Map(),
    claimVerifications: new Map(),
  };
  blockHeight: number = 100;
  caller: string = "ST1TEST";

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      oracleContract: "ST1TEST",
      verificationThreshold: 75,
      maxClaimAmount: 1000000,
      claimExpiryDuration: 2592000,
      claims: new Map(),
      claimVerifications: new Map(),
    };
    this.blockHeight = 100;
    this.caller = "ST1TEST";
  }

  getClaim(id: number): Claim | null {
    return this.state.claims.get(id) || null;
  }

  getClaimVerification(id: number): ClaimVerification | null {
    return this.state.claimVerifications.get(id) || null;
  }

  setOracleContract(newOracle: string): Result<boolean, number> {
    if (this.caller !== "ST1TEST" && this.caller !== this.state.oracleContract)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.oracleContract = newOracle;
    return { ok: true, value: true };
  }

  setVerificationThreshold(newThreshold: number): Result<boolean, number> {
    if (this.caller !== "ST1TEST" && this.caller !== this.state.oracleContract)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newThreshold < 50 || newThreshold > 100)
      return { ok: false, value: ERR_VERIFICATION_THRESHOLD_NOT_MET };
    this.state.verificationThreshold = newThreshold;
    return { ok: true, value: true };
  }

  setMaxClaimAmount(newMax: number): Result<boolean, number> {
    if (this.caller !== "ST1TEST" && this.caller !== this.state.oracleContract)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newMax <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    this.state.maxClaimAmount = newMax;
    return { ok: true, value: true };
  }

  setClaimExpiryDuration(newDuration: number): Result<boolean, number> {
    if (this.caller !== "ST1TEST" && this.caller !== this.state.oracleContract)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newDuration <= 0) return { ok: false, value: ERR_INVALID_TIMESTAMP };
    this.state.claimExpiryDuration = newDuration;
    return { ok: true, value: true };
  }

  submitClaimForVerification(
    claimId: number,
    sessionId: number,
    policyId: number,
    claimAmount: number,
    diagnosisCode: string,
    serviceCode: string,
    claimType: string,
    provider: string
  ): Result<number, number> {
    if (claimId <= 0) return { ok: false, value: ERR_INVALID_CLAIM_ID };
    if (sessionId <= 0) return { ok: false, value: ERR_INVALID_SESSION_ID };
    if (policyId <= 0) return { ok: false, value: ERR_INVALID_POLICY_ID };
    if (claimAmount <= 0 || claimAmount > this.state.maxClaimAmount)
      return { ok: false, value: ERR_INVALID_AMOUNT };
    if (diagnosisCode.length === 0)
      return { ok: false, value: ERR_INVALID_DIAGNOSIS_CODE };
    if (serviceCode.length === 0)
      return { ok: false, value: ERR_INVALID_SERVICE_CODE };
    if (!["consultation", "prescription", "follow-up"].includes(claimType))
      return { ok: false, value: ERR_INVALID_CLAIM_TYPE };
    if (this.state.claims.has(claimId))
      return { ok: false, value: ERR_CLAIM_ALREADY_VERIFIED };

    const claim: Claim = {
      sessionId,
      policyId,
      claimAmount,
      timestamp: this.blockHeight,
      claimant: this.caller,
      provider,
      diagnosisCode,
      serviceCode,
      status: "pending",
      verified: false,
      oracleResponse: null,
      claimType,
    };
    this.state.claims.set(claimId, claim);
    return { ok: true, value: claimId };
  }

  verifyClaim(
    claimId: number,
    sessionRecorder: MockSessionRecorder,
    policyManagement: MockPolicyManagement,
    oracle: MockOracle
  ): Result<boolean, number> {
    const claim = this.state.claims.get(claimId);
    if (!claim) return { ok: false, value: ERR_INVALID_CLAIM_ID };
    if (claim.verified) return { ok: false, value: ERR_CLAIM_ALREADY_VERIFIED };
    if (this.blockHeight - claim.timestamp >= this.state.claimExpiryDuration)
      return { ok: false, value: ERR_CLAIM_EXPIRED };

    const sessionRes = sessionRecorder.getSession(claim.sessionId);
    if (!sessionRes.ok) return sessionRes;
    const session = sessionRes.value;
    if (!session.participants.includes(claim.claimant))
      return { ok: false, value: ERR_PATIENT_NOT_COVERED };
    if (!session.participants.includes(claim.provider))
      return { ok: false, value: ERR_PROVIDER_NOT_VERIFIED };

    const policyRes = policyManagement.getPolicy(claim.policyId);
    if (!policyRes.ok) return policyRes;
    const policy = policyRes.value;
    if (policy.insured !== claim.claimant)
      return { ok: false, value: ERR_PATIENT_NOT_COVERED };
    if (policy.expiry <= this.blockHeight)
      return { ok: false, value: ERR_POLICY_EXPIRED };
    if (claim.claimAmount > policy.coverage)
      return { ok: false, value: ERR_CLAIM_AMOUNT_EXCEEDS_COVERAGE };
    if (!policy.coveredServices.includes(claim.serviceCode))
      return { ok: false, value: ERR_INVALID_SERVICE_CODE };

    const oracleRes = oracle.validateDiagnosis(
      claim.diagnosisCode,
      claim.claimant,
      claim.provider
    );
    if (!oracleRes.ok) return oracleRes;
    if (!oracleRes.value)
      return { ok: false, value: ERR_ORACLE_VALIDATION_FAILED };

    this.state.claims.set(claimId, {
      ...claim,
      verified: true,
      status: "verified",
      oracleResponse: true,
    });
    this.state.claimVerifications.set(claimId, {
      score: 100,
      verifier: this.caller,
      timestamp: this.blockHeight,
    });
    return { ok: true, value: true };
  }

  denyClaim(claimId: number, reason: string): Result<boolean, number> {
    const claim = this.state.claims.get(claimId);
    if (!claim) return { ok: false, value: ERR_INVALID_CLAIM_ID };
    if (this.caller !== "ST1TEST" && this.caller !== this.state.oracleContract)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (claim.verified) return { ok: false, value: ERR_CLAIM_ALREADY_VERIFIED };

    this.state.claims.set(claimId, {
      ...claim,
      verified: false,
      status: "denied",
    });
    return { ok: true, value: true };
  }

  getClaimStatus(claimId: number): Result<string, number> {
    const claim = this.state.claims.get(claimId);
    if (!claim) return { ok: false, value: ERR_INVALID_CLAIM_ID };
    return { ok: true, value: claim.status };
  }

  isClaimVerified(claimId: number): Result<boolean, number> {
    const claim = this.state.claims.get(claimId);
    if (!claim) return { ok: false, value: ERR_INVALID_CLAIM_ID };
    return { ok: true, value: claim.verified };
  }
}

describe("ClaimVerifier", () => {
  let contract: ClaimVerifierMock;
  let sessionRecorder: MockSessionRecorder;
  let policyManagement: MockPolicyManagement;
  let oracle: MockOracle;

  beforeEach(() => {
    contract = new ClaimVerifierMock();
    sessionRecorder = new MockSessionRecorder();
    policyManagement = new MockPolicyManagement();
    oracle = new MockOracle();
    contract.reset();
  });

  it("submits a claim successfully", () => {
    const result = contract.submitClaimForVerification(
      1,
      100,
      200,
      500,
      "D123",
      "S456",
      "consultation",
      "ST2PROVIDER"
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);

    const claim = contract.getClaim(1);
    expect(claim?.sessionId).toBe(100);
    expect(claim?.policyId).toBe(200);
    expect(claim?.claimAmount).toBe(500);
    expect(claim?.claimant).toBe("ST1TEST");
    expect(claim?.provider).toBe("ST2PROVIDER");
    expect(claim?.diagnosisCode).toBe("D123");
    expect(claim?.serviceCode).toBe("S456");
    expect(claim?.status).toBe("pending");
    expect(claim?.verified).toBe(false);
    expect(claim?.oracleResponse).toBe(null);
    expect(claim?.claimType).toBe("consultation");
  });

  it("rejects duplicate claim submission", () => {
    contract.submitClaimForVerification(
      1,
      100,
      200,
      500,
      "D123",
      "S456",
      "consultation",
      "ST2PROVIDER"
    );
    const result = contract.submitClaimForVerification(
      1,
      101,
      201,
      501,
      "D124",
      "S457",
      "prescription",
      "ST3PROVIDER"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_CLAIM_ALREADY_VERIFIED);
  });

  it("rejects invalid claim amount", () => {
    const result = contract.submitClaimForVerification(
      1,
      100,
      200,
      0,
      "D123",
      "S456",
      "consultation",
      "ST2PROVIDER"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_AMOUNT);
  });

  it("verifies a claim successfully", () => {
    contract.submitClaimForVerification(
      1,
      100,
      200,
      500,
      "D123",
      "S456",
      "consultation",
      "ST2PROVIDER"
    );

    sessionRecorder.sessions.set(100, {
      duration: 30,
      participants: ["ST1TEST", "ST2PROVIDER"],
      notesHash: new Uint8Array(32),
      timestamp: 90,
    });

    policyManagement.policies.set(200, {
      coverage: 1000,
      expiry: 200,
      coveredServices: ["S456"],
      insured: "ST1TEST",
    });

    const result = contract.verifyClaim(
      1,
      sessionRecorder,
      policyManagement,
      oracle
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const claim = contract.getClaim(1);
    expect(claim?.verified).toBe(true);
    expect(claim?.status).toBe("verified");
    expect(claim?.oracleResponse).toBe(true);

    const verification = contract.getClaimVerification(1);
    expect(verification?.score).toBe(100);
    expect(verification?.verifier).toBe("ST1TEST");
    expect(verification?.timestamp).toBe(100);
  });

  it("rejects verification for expired claim", () => {
    contract.submitClaimForVerification(
      1,
      100,
      200,
      500,
      "D123",
      "S456",
      "consultation",
      "ST2PROVIDER"
    );
    contract.blockHeight = 100 + 2592000;
    const result = contract.verifyClaim(
      1,
      sessionRecorder,
      policyManagement,
      oracle
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_CLAIM_EXPIRED);
  });

  it("rejects verification for non-covered service", () => {
    contract.submitClaimForVerification(
      1,
      100,
      200,
      500,
      "D123",
      "S456",
      "consultation",
      "ST2PROVIDER"
    );

    sessionRecorder.sessions.set(100, {
      duration: 30,
      participants: ["ST1TEST", "ST2PROVIDER"],
      notesHash: new Uint8Array(32),
      timestamp: 90,
    });

    policyManagement.policies.set(200, {
      coverage: 1000,
      expiry: 200,
      coveredServices: ["S999"],
      insured: "ST1TEST",
    });

    const result = contract.verifyClaim(
      1,
      sessionRecorder,
      policyManagement,
      oracle
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_SERVICE_CODE);
  });

  it("denies a claim successfully", () => {
    contract.submitClaimForVerification(
      1,
      100,
      200,
      500,
      "D123",
      "S456",
      "consultation",
      "ST2PROVIDER"
    );
    const result = contract.denyClaim(1, "Invalid data");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const claim = contract.getClaim(1);
    expect(claim?.status).toBe("denied");
    expect(claim?.verified).toBe(false);
  });

  it("rejects deny by unauthorized caller", () => {
    contract.submitClaimForVerification(
      1,
      100,
      200,
      500,
      "D123",
      "S456",
      "consultation",
      "ST2PROVIDER"
    );
    contract.caller = "ST3FAKE";
    const result = contract.denyClaim(1, "Invalid data");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("gets claim status correctly", () => {
    contract.submitClaimForVerification(
      1,
      100,
      200,
      500,
      "D123",
      "S456",
      "consultation",
      "ST2PROVIDER"
    );
    const result = contract.getClaimStatus(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe("pending");
  });

  it("checks if claim is verified correctly", () => {
    contract.submitClaimForVerification(
      1,
      100,
      200,
      500,
      "D123",
      "S456",
      "consultation",
      "ST2PROVIDER"
    );

    sessionRecorder.sessions.set(100, {
      duration: 30,
      participants: ["ST1TEST", "ST2PROVIDER"],
      notesHash: new Uint8Array(32),
      timestamp: 90,
    });

    policyManagement.policies.set(200, {
      coverage: 1000,
      expiry: 200,
      coveredServices: ["S456"],
      insured: "ST1TEST",
    });

    contract.verifyClaim(1, sessionRecorder, policyManagement, oracle);

    const result = contract.isClaimVerified(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
  });

  it("sets oracle contract successfully", () => {
    const result = contract.setOracleContract("ST3NEW");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.oracleContract).toBe("ST3NEW");
  });

  it("rejects setting oracle by unauthorized", () => {
    contract.caller = "ST4FAKE";
    const result = contract.setOracleContract("ST3NEW");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("sets verification threshold successfully", () => {
    const result = contract.setVerificationThreshold(80);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.verificationThreshold).toBe(80);
  });

  it("rejects invalid verification threshold", () => {
    const result = contract.setVerificationThreshold(40);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_VERIFICATION_THRESHOLD_NOT_MET);
  });

  it("sets max claim amount successfully", () => {
    const result = contract.setMaxClaimAmount(2000000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.maxClaimAmount).toBe(2000000);
  });

  it("rejects invalid max claim amount", () => {
    const result = contract.setMaxClaimAmount(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_AMOUNT);
  });

  it("sets claim expiry duration successfully", () => {
    const result = contract.setClaimExpiryDuration(5000000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.claimExpiryDuration).toBe(5000000);
  });

  it("rejects invalid claim expiry duration", () => {
    const result = contract.setClaimExpiryDuration(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_TIMESTAMP);
  });

  it("rejects verification without oracle response", () => {
    class FailingOracle extends MockOracle {
      validateDiagnosis(
        code: string,
        claimant: string,
        provider: string
      ): Result<boolean, number> {
        return { ok: false, value: ERR_MISSING_ORACLE_RESPONSE };
      }
    }
    const failingOracle = new FailingOracle();

    contract.submitClaimForVerification(
      1,
      100,
      200,
      500,
      "D123",
      "S456",
      "consultation",
      "ST2PROVIDER"
    );

    sessionRecorder.sessions.set(100, {
      duration: 30,
      participants: ["ST1TEST", "ST2PROVIDER"],
      notesHash: new Uint8Array(32),
      timestamp: 90,
    });

    policyManagement.policies.set(200, {
      coverage: 1000,
      expiry: 200,
      coveredServices: ["S456"],
      insured: "ST1TEST",
    });

    const result = contract.verifyClaim(
      1,
      sessionRecorder,
      policyManagement,
      failingOracle
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MISSING_ORACLE_RESPONSE);
  });

  it("rejects verification on oracle failure", () => {
    class FailingOracle extends MockOracle {
      validateDiagnosis(
        code: string,
        claimant: string,
        provider: string
      ): Result<boolean, number> {
        return { ok: true, value: false };
      }
    }
    const failingOracle = new FailingOracle();

    contract.submitClaimForVerification(
      1,
      100,
      200,
      500,
      "D123",
      "S456",
      "consultation",
      "ST2PROVIDER"
    );

    sessionRecorder.sessions.set(100, {
      duration: 30,
      participants: ["ST1TEST", "ST2PROVIDER"],
      notesHash: new Uint8Array(32),
      timestamp: 90,
    });

    policyManagement.policies.set(200, {
      coverage: 1000,
      expiry: 200,
      coveredServices: ["S456"],
      insured: "ST1TEST",
    });

    const result = contract.verifyClaim(
      1,
      sessionRecorder,
      policyManagement,
      failingOracle
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ORACLE_VALIDATION_FAILED);
  });

  it("rejects verification for expired policy", () => {
    contract.submitClaimForVerification(
      1,
      100,
      200,
      500,
      "D123",
      "S456",
      "consultation",
      "ST2PROVIDER"
    );

    sessionRecorder.sessions.set(100, {
      duration: 30,
      participants: ["ST1TEST", "ST2PROVIDER"],
      notesHash: new Uint8Array(32),
      timestamp: 90,
    });

    policyManagement.policies.set(200, {
      coverage: 1000,
      expiry: 99,
      coveredServices: ["S456"],
      insured: "ST1TEST",
    });

    const result = contract.verifyClaim(
      1,
      sessionRecorder,
      policyManagement,
      oracle
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_POLICY_EXPIRED);
  });

  it("rejects verification if claim amount exceeds coverage", () => {
    contract.submitClaimForVerification(
      1,
      100,
      200,
      1500,
      "D123",
      "S456",
      "consultation",
      "ST2PROVIDER"
    );

    sessionRecorder.sessions.set(100, {
      duration: 30,
      participants: ["ST1TEST", "ST2PROVIDER"],
      notesHash: new Uint8Array(32),
      timestamp: 90,
    });

    policyManagement.policies.set(200, {
      coverage: 1000,
      expiry: 200,
      coveredServices: ["S456"],
      insured: "ST1TEST",
    });

    const result = contract.verifyClaim(
      1,
      sessionRecorder,
      policyManagement,
      oracle
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_CLAIM_AMOUNT_EXCEEDS_COVERAGE);
  });
});
