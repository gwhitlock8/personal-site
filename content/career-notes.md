# Career notes

<!--
Each "##" section is one story the assistant can tell. Plain notes are fine.
Sections left empty (only a comment) are skipped, so the assistant won't mention them.
A good story covers: the situation, what you built or did, what changed.
-->

## An AI prototype that won a customer deal
At DevRev, Gavin built an AI prototype (a POC) for a fractional CFO firm whose proposals took about two weeks to produce after a discovery call; the firm's Head of Business Development pushed to fix that, and the firm's one rule was that a CPA or fractional CFO reviews every proposal before it goes out. When notes from a discovery call came in, a workflow parsed them to work out what the prospect needed, researched the company (location, size, headcount), looked through past proposals for similar ones, and used AI to draft a new proposal. The firm's CPAs and fractional CFOs reviewed the draft. Once they approved it, the workflow pulled the prospect's contact details from the CRM and sent the proposal. The workflow cut the turnaround from about two weeks to two hours, and the customer bought DevRev.

## Getting ServiceNow to deploy into GCP for a bank
ServiceNow's cloud management in ITOM deployed through Terraform to AWS and Azure, but not GCP. A large US bank Gavin supported ran its entire cloud footprint on GCP. Working with the bank's engineers, he built a POC that orchestrated and stood up workflows in GCP, using infrastructure-as-code tools (Terraform) and API connections. He rewrote the Terraform templates and connected the right API endpoints, and built a custom catalog so the end user could choose which components and services were deployed into their GCP project.

Before the POC, anyone outside the cloud engineering team needed manual approval to provision anything in GCP. The POC checked each request against policy: in-policy requests were provisioned automatically and out-of-policy ones went to a human for approval, which cut provisioning time significantly. The POC kept an accurate inventory of everything it deployed, tagged the resources appropriately, and surfaced opportunities for cost optimization. It was eventually released as an offering within the product, which had previously supported only AWS and Azure.

## Dia, a command-line demo builder for DevRev
At DevRev, Gavin built a prospect-agnostic demo builder in about a week. It's a command-line tool called Dia, on GitHub at github.com/gwhitlock8/devrev-implementation-agent. You describe the demo in plain English, for example a support POC for a fictional company with a set of capabilities, tickets and articles, and Claude writes a blueprint. A deterministic planner checks the blueprint and turns it into an ordered list of steps, and an executor runs them against the DevRev API with retries and a resume option. Dia cut a custom demo environment from a couple of days to a couple of hours: given the industry and the sales engineer's discovery notes, it seeds the instance with relevant synthetic data and builds workflows and processes around it, so the sales engineer can focus on the details of the demo instead of building the narrative. Dia also writes a click-by-click demo narrative, and when the demo is over it deletes everything it created. It ships with blueprints for migrations from Jira, ServiceNow, Zendesk, Freshdesk and HubSpot. The demos show the power of DevRev's AI context layer on data shaped like what companies keep in their systems of record.

## Selling AI to go-to-market teams with DevRev Grow
At DevRev, Gavin also sold to go-to-market teams. DevRev is itself a CRM, and its sales product, Grow, could act as the system of record or sit on top of CRMs like Salesforce and HubSpot. Grow automated the routine work that weighs on sales teams. Calls recorded in Gong or Granola flowed in as meeting objects linked to the opportunity, so AI could build call plans and account plans from what was discussed on a discovery call or an SDR's outreach call, giving sellers real context before a conversation. It also automated CRM hygiene, a large administrative burden for most sales teams. Gavin built the Grow demos and POCs himself, including the Salesforce, HubSpot, Gong and Granola integrations. The fractional CFO deal was a Grow win: it covered CRM hygiene plus a proposal workflow that shortened the time from discovery call to proposal.

## Enablement and training
Enablement and training run through Gavin's career. At DevRev, he took part in several cycles of partner enablement, teaching partners the platform, its technical underpinnings and how to sell it. Early in his career, as an Implementation Associate at athenahealth, he trained support staff and providers on the athenahealth platform, showing them how to use their time on it well and provide better care to patients.

## Bringing customer feedback to Product
Gavin has passed customer feedback to product teams throughout his career. In sales engineering, he brings back what he hears from prospects during the sales process. In customer success, post-sale, customers using the product found gaps whose fixes could help them and other customers, and he took those to the product team.

## Integrations with Microsoft Teams and Slack
Gavin has built integrations with both Microsoft Teams and Slack, at ServiceNow and at DevRev. At ServiceNow, Microsoft Teams was the single entry point for an AI employee self-service POC he built.

## SSO provisioning through Microsoft Entra
Gavin has built integrations for POCs with Microsoft Entra, RingCentral and Ignition. For Entra, he wrote the OAuth authentication that let a user request access to a third-party application and have SSO access provisioned automatically. He did not write custom APIs or webhooks for these.

## Moving from customer success into sales engineering
In 2021 Gavin moved from Senior Enterprise CSM to Sales Engineer at LogicMonitor. As a CSM he managed 17 of the company's largest accounts with net revenue retention above 100% and no churn, which gave him a practical view of what customers need after the deal closes. He closed more than $150K in new business while ramping as an SE.

## A DEX integration for Now Assist
As an AI Solution Architect at ServiceNow, Gavin built a Now Assist POC and integrated a digital employee experience (DEX) tool, so the assistant could fix IT issues affecting an individual employee's own machine. The integration was custom-built for the POC.

## Why he went to a coding bootcamp (Flatiron School)
As a customer success manager at ClearDATA, Gavin worked in the AWS and Azure consoles every day and leaned far more technical than other CSMs, but his title didn't show it. He enrolled in Flatiron School's full-stack software engineering bootcamp in 2019 to make those technical skills official on his resume, planning to move into a solution consultant role afterward. At Flatiron he learned full-stack web development, mainly Ruby on Rails, plus React and JavaScript. His bootcamp projects are on his GitHub (github.com/gwhitlock8).

He graduated in March 2020, just as the pandemic shutdowns began. With hiring uncertain, he went back to customer success, as a Senior Enterprise CSM at LogicMonitor managing the company's largest customers. He learned the platform end to end and put his coding skills to work, writing custom LogicMonitor DataSources and scripts in Groovy that ran on the LogicMonitor Collector, the lightweight app that monitors infrastructure in a customer's environment. In 2021 he made the move into sales engineering at LogicMonitor.

## How he uses his coding skills now
Gavin no longer writes code professionally; he builds prototypes with AI coding tools like Claude Code and Codex. His development background still matters for deep troubleshooting: he inspects the API calls a system makes, reads the code when he needs to, and works through issues in the console and the browser's DevTools.

## How he runs discovery and builds the demo
Before a discovery call, Gavin researches the business: for public companies, the 10-K and 10-Qs, plus blog posts and what employees share on LinkedIn. He uses AI tools to distill that research into a few hypotheses about the problems the company is likely facing. He doesn't lead with those assumptions on the call unless the conversation goes there; the goal of discovery is to hear the pain points in the customer's own words, and why they took the call, so the solution can be tied to outcomes that address them.

He usually opens with "What brought you to the call today?" From there he works through what solutions they use now, the process they follow to deal with the problem, and the exact step in their workflow where the pain shows up. In his experience, almost every pain point comes back to lost efficiency or money, so he asks how it's hurting the bottom line. For the economic buyer, the solution has to fix the problem in a way that makes or saves them money and keeps paying off.

He qualifies deals with MEDDPICC (Metrics, Economic buyer, Decision criteria, Decision process, Paper process, Identify pain, Champion, Competition).

Discovery shapes the demo. Gavin builds custom demos rather than canned ones, which he thinks only help when a prospect just needs to see the interface. The demo plays back the discovery call: here's what we talked about, here's how each pain point and technical requirement maps to the product, and here's how it gets solved. He structures demos with Peter Cohan's Great Demo! method: do the last thing first by showing the end result the customer cares about, then walk through how to get there, peeling back more detail only where the audience is interested.
