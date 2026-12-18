# Problem Statement

## The Incident Investigation Crisis

Software engineering teams face a critical problem: **incident knowledge is trapped in silos, lost over time, and never systematically reused.**

### Current State

1. **No Institutional Memory**: When an incident occurs, engineers start from scratch. Previous similar incidents, their root causes, and attempted fixes are scattered across:
   - Post-mortem documents in Confluence/Notion
   - Slack channels that expire
   - Individual engineers' memories
   - Ticket systems without semantic search

2. **Repeated Failures**: Teams repeatedly attempt the same failed fixes because there's no accessible record of what didn't work before.

3. **Inconsistent Investigation Quality**: Junior engineers lack the pattern recognition of seniors. Investigations vary wildly in thoroughness.

4. **AI Tools Are Not Grounded**: Generic LLMs hallucinate root causes, invent fake evidence, and provide unverifiable confidence scores. They cannot access team-specific history.

5. **No Verification Loop**: AI suggestions are accepted or rejected without recording the outcome for future learning.

### Impact

- **Mean Time to Resolution (MTTR)** increases by 3-5x for recurring incident patterns
- **Engineer burnout** from repetitive firefighting
- **Knowledge loss** when team members leave
- **Compliance gaps** from undocumented investigation trails

## The ResolveIQ Solution

ResolveIQ is an **AI-assisted incident investigation platform** that:

1. **Remembers** every incident in a semantic memory bank (Hindsight)
2. **Recalls** relevant historical evidence for new investigations
3. **Reasons** strictly from retrieved evidence using structured AI output
4. **Validates** every AI claim against actual stored records
5. **Tracks** human verification to close the learning loop
6. **Improves** future investigations with verified outcomes

### Key Differentiators

| Generic AI (ChatGPT) | ResolveIQ |
|---------------------|-----------|
| Reasons from training data | Reasons from YOUR team's incidents |
| Hallucinates evidence | Validates every evidence reference |
| Single confidence score | Per-hypothesis confidence with evidence citations |
| No memory of failed fixes | Detects and warns about previously failed fixes |
| Black-box output | Traceable, verifiable, human-in-the-loop |

---

## Target Users

- **SRE/Platform Engineers**: Primary investigators
- **Incident Commanders**: Need quick situational awareness
- **Engineering Managers**: Track investigation quality and patterns
- **On-call Engineers**: Rapid access to relevant history at 3 AM