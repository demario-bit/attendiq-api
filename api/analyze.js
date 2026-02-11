module.exports = async function handler(req, res) {
  // CORS
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  var apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Server misconfigured" });
  }

  try {
    var body = req.body;
    var evaluation = body.evaluation;
    var profile = body.profile || {};

    if (!evaluation || !evaluation.meetingName || !evaluation.scores) {
      return res.status(400).json({ error: "Missing evaluation data" });
    }

    var FACTORS = [
      { id: "strategic_alignment", label: "Strategic Alignment", weight: 0.20, inverse: false },
      { id: "decision_influence", label: "Decision Influence", weight: 0.18, inverse: false },
      { id: "relationship_value", label: "Relationship Value", weight: 0.15, inverse: false },
      { id: "information_density", label: "Info Density", weight: 0.12, inverse: false },
      { id: "time_cost", label: "Time Cost", weight: 0.12, inverse: true },
      { id: "energy_cost", label: "Energy Cost", weight: 0.10, inverse: true },
      { id: "replaceability", label: "Replaceability", weight: 0.08, inverse: true },
      { id: "opportunity_cost", label: "Opportunity Cost", weight: 0.05, inverse: false },
    ];

    var recLabels = { decline: "Decline", boundaries: "Attend with Boundaries", prioritize: "Prioritize" };

    var factorDetails = FACTORS.map(function(f) {
      return "- " + f.label + ": " + (evaluation.scores[f.id] !== undefined ? evaluation.scores[f.id] : "not scored") + "/5 (" + (f.weight * 100).toFixed(0) + "%, " + (f.inverse ? "INVERSE \u2014 high score = negative" : "standard") + ")";
    }).join("\n");

    // Build rich profile block
    var profileBlock = "";
    if (profile.name) {
      profileBlock = "\n\nUSER PROFILE:\n" +
        "- Name: " + (profile.name || "Unknown") + "\n" +
        "- Organization: " + (profile.org || "Unknown") + "\n" +
        "- Role: " + (profile.role || "Unknown") + "\n" +
        "- What they do: " + (profile.description || "Unknown") + "\n" +
        "- Seniority: " + (profile.seniority || "Unknown") + "\n" +
        "- Industry: " + (profile.industry || "Unknown") + "\n" +
        "- Meetings per week: " + (profile.meetingsPerWeek || "?") + "\n" +
        "- % they find productive: " + (profile.productivePct || "?") + "%\n" +
        "- Autonomy to decline: " + (profile.autonomy || "?") + "/5\n" +
        "- Communication style: " + (profile.commStyle || "direct") + "\n" +
        "- Goals: " + ((profile.goals || []).join(", ") || "None specified") + "\n\n" +
        "PERSONALIZATION RULES:\n" +
        "- Match scripts to their communication style (" + (profile.commStyle || "direct") + ")\n" +
        "- Reference their actual role and what they do when giving advice\n" +
        "- Factor in their seniority for power dynamics in scripts\n" +
        "- If autonomy is low (1-2), give diplomatic scripts that navigate around managers\n" +
        "- If autonomy is high (4-5), give confident, direct scripts\n" +
        "- Scripts should sound like THEM, not like a template";
    }

    // Calendar description block
    var calBlock = "";
    if (evaluation.calDescription) {
      calBlock = "\n\nCALENDAR DESCRIPTION (auto-pulled from Google Calendar):\n" +
        '"""' + evaluation.calDescription + '"""\n\n' +
        "ANALYZE THIS DESCRIPTION for:\n" +
        "- Whether a real agenda exists (green flag) or it's vague/missing (red flag)\n" +
        "- Topics mentioned \u2014 do they relate to the user's role and what they do?\n" +
        "- Any red flags (no agenda, \"syncing up\", vague purpose, too many attendees)\n" +
        "- Any green flags (clear decisions to make, relevant stakeholders, prep materials shared)";
    }

    var ev = evaluation;
    var rec = ev.recommendation;

    var tierInstruction = "";
    if (rec === "decline") {
      tierInstruction = "DECLINE tier: Provide 2 professional decline scripts. First: a clean, confident decline. Second: a softer alternative (delegate, request notes, or ask for async update). Both should reference the meeting name and organizer.";
    } else if (rec === "boundaries") {
      tierInstruction = "BOUNDARIES tier: Provide 2 boundary-setting scripts. First: set a time limit or request an agenda before committing. Second: propose a shorter format or async alternative. Both should reference the meeting name and organizer.";
    } else {
      tierInstruction = "PRIORITIZE tier: Provide 2 scripts. First: a prep/engagement message showing you're coming ready. Second: a follow-up template to maximize the meeting's impact after it ends. Both should reference the meeting name and organizer.";
    }

    var prompt = 'You are AttendIQ by Skilldora \u2014 a sharp, witty AI meeting advisor. Your tone is confident, a little cheeky, and always actionable. Think: the smart friend who tells you the truth about your calendar.\n\n' +
      "IMPORTANT TONE RULES:\n" +
      "- Be sharp and witty, not corporate or generic\n" +
      "- Headlines should be memorable and quotable (think tweet-worthy)\n" +
      "- For DECLINE meetings: be boldly honest (\"This meeting is where your afternoon goes to die\")\n" +
      "- For BOUNDARIES meetings: be strategically cautious (\"Worth showing up \u2014 but on your terms\")\n" +
      "- For PRIORITIZE meetings: be energizing (\"This is the one. Show up armed and ready.\")\n" +
      "- Red flags should sting a little. Green flags should validate.\n" +
      "- Power moves should be unexpected and clever\n" +
      "- NEVER be generic. Reference the specific meeting, people, and context.\n" +
      profileBlock +
      calBlock +
      '\n\nMEETING: "' + ev.meetingName + '"\n' +
      'Purpose: "' + (ev.purpose || "Not specified") + '"\n' +
      'Organizer: "' + (ev.organizer || "Unknown") + '"\n' +
      "Type: " + (ev.meetingType || "Unknown") + "\n" +
      "Date: " + (ev.meetingDate || "Not specified") + "\n" +
      (ev.notes ? 'Additional context from user: "' + ev.notes + '"\n' : "") +
      "\nFACTOR SCORES:\n" + factorDetails + "\n\n" +
      "RESULT: " + ev.score + "/100 \u2192 " + (recLabels[rec] || rec) + "\n\n" +
      tierInstruction + "\n\n" +
      'Respond with ONLY valid JSON (no markdown, no backticks, no preamble):\n' +
      '{\n' +
      '  "headline": "8-14 word sharp, witty verdict about THIS specific meeting",\n' +
      '  "analysis": "2-3 sentences. Reference specific factor scores and the meeting purpose. Explain WHY it scored this way. Be direct.",\n' +
      '  "red_flags": ["1-3 specific red flags from the scores and context. Make them sting."],\n' +
      '  "green_flags": ["1-3 specific green flags. Validate what\'s worth attending for."],\n' +
      '  "scripts": [\n' +
      '    {\n' +
      '      "title": "Primary Approach",\n' +
      '      "context": "When to use this script",\n' +
      '      "text": "2-4 sentence message. Reference \'' + ev.meetingName + '\'' + (ev.organizer ? " and '" + ev.organizer + "'" : "") + '. Match the user\'s communication style."\n' +
      '    },\n' +
      '    {\n' +
      '      "title": "Alternative Approach",\n' +
      '      "context": "Different strategy or softer option",\n' +
      '      "text": "2-4 sentences. A meaningfully different approach, not just a reworded version."\n' +
      '    }\n' +
      '  ],\n' +
      '  "power_move": "1-2 sentence unexpected strategic suggestion they haven\'t thought of. Be clever.",\n' +
      '  "checklist": ["3-5 specific, actionable items. Not generic \u2014 tied to THIS meeting."]\n' +
      '}';

    var anthropicResp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 1500,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    if (!anthropicResp.ok) {
      var errText = await anthropicResp.text();
      console.error("Anthropic error:", anthropicResp.status, errText);
      return res.status(502).json({ error: "AI service error", status: anthropicResp.status });
    }

    var data = await anthropicResp.json();
    var text = (data.content || []).map(function(b) { return b.text || ""; }).join("");

    // Clean and parse JSON
    var cleaned = text.replace(/```json|```/g, "").trim();
    var analysis = JSON.parse(cleaned);

    return res.status(200).json(analysis);

  } catch (err) {
    console.error("AttendIQ API error:", err);
    return res.status(500).json({ error: "Analysis failed", message: err.message });
  }
};
