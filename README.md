# ⚡ Spark Warden
### From job descriptions to verified electrical safety assessments.

**Gemini-powered pre-work safety assessment for electricians and HVAC technicians.**

Spark Warden transforms unstructured job descriptions and equipment information into structured, actionable safety assessments. It uses Google's Gemini to interpret technical information, then applies deterministic safety rules to evaluate potential risks before work begins.

The goal is simple: help technicians make more informed safety decisions before touching electrical equipment.

---

## The Problem

Electrical work involves risks that cannot be overlooked. Before starting a job, technicians need to understand equipment specifications, identify potential hazards, and verify that the working conditions meet relevant safety requirements.

However, information is not always presented in a convenient format. Job descriptions may be incomplete, equipment specifications may be buried in nameplate images, and important safety considerations can be overlooked.

**Spark Warden bridges this gap between unstructured information and actionable safety checks.**

## The Solution

Spark Warden provides a simple interface where technicians can describe an electrical job and optionally upload an equipment nameplate image.

The application processes this information and produces a structured assessment that helps technicians identify potential safety concerns before beginning work.

### How It Works

1. **Submit job information:** Describe the electrical task using natural language.
2. **Upload equipment information:** Optionally provide an image of the equipment nameplate.
3. **AI-powered extraction:** Google Gemini interprets the submitted information and extracts relevant technical specifications.
4. **Rule-based verification:** Extracted values are evaluated against predefined safety rules.
5. **Safety assessment:** The application produces a verdict and identifies potential safety concerns.

## Key Features

- **Natural Language Input:** Accepts unstructured electrical job descriptions.
- **Image-based Extraction:** Uses Gemini to interpret equipment nameplate images.
- **Structured Technical Data:** Extracts relevant electrical specifications into machine-readable data.
- **Rule-based Safety Evaluation:** Applies predefined logic to assess extracted information rather than relying entirely on AI-generated conclusions.
- **Safety Verdicts:** Presents the outcome of the assessment to help technicians identify potential risks.
- **Pre-work Safety Focus:** Encourages technicians to evaluate important safety considerations before starting a job.

## Technical Approach

One of the central design decisions behind Spark Warden is the separation of AI interpretation from safety verification.

Gemini is responsible for understanding unstructured information and extracting relevant technical values. The application's deterministic evaluation logic is responsible for applying predefined safety rules.

This separation is important because an AI-generated interpretation should not automatically be treated as a verified safety decision.

### Architecture Overview

```text
       Technician
           |
           v
   Job Description
   + Equipment Image
           |
           v
      Gemini API
           |
           v
  Structured Extraction
           |
           v
  Rule-based Evaluation
           |
           v
    Safety Assessment
           |
           v
   Technician Action
```

## Technology Stack

- **JavaScript / Node.js** – Application logic and server runtime.
- **Express.js** – Backend server.
- **Google Gemini API** – Natural language understanding and image-based information extraction.
- **HTML, CSS and JavaScript** – User interface.
- **Docker** – Application containerisation.

## Getting Started

### Prerequisites

- Node.js 20 or later.
- npm.
- A Google Gemini API key.

### Installation

Clone the repository:

```bash
git clone https://github.com/Muzi-Dube/Spark-Warden.git
cd Spark-Warden
```
Install dependencies:

```bash
npm install
```

Configure your Gemini API key as an environment variable:

```bash
GEMINI_API_KEY=your_api_key
```

Start the application using the appropriate start script defined in `package.json`.

Open the local application in your browser using the server's configured address and port.

### Automated Tests

Run the offline test suite with `npm test`. See [TESTING.md](./TESTING.md) for coverage and test scope.

## Safety Disclaimer

Spark Warden is a decision-support tool designed to assist with preliminary electrical safety assessments.

It is not a substitute for qualified professional judgement, applicable electrical regulations, manufacturer documentation, or established workplace safety procedures. Ampacity values are based on a simplified copper table; always follow local code, equipment documentation, and qualified supervision.

AI-extracted information and automated assessments must be independently verified before any electrical work is undertaken.

Contact details on the Contact page are fictional.

## The Vision

Spark Warden explores how AI can be used beyond generating text and answering questions.

By combining multimodal AI with deterministic verification, the project demonstrates how unstructured real-world information can be transformed into structured outputs that support meaningful decisions.

**Interpret. Verify. Act.**

---

Built for **PromptWars × In AI Era – From Chaos to Action: The Gemini Life Bridge**.
