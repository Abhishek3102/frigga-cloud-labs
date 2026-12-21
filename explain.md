# Frigga Cloud Labs Service Desk - Detailed Description

## Overview
Frigga Cloud Labs is an AI-Powered Service Desk platform designed to streamline IT support operations through intelligent automation, natural language processing, and seamless integration with existing IT infrastructure.

## 🎯 Primary Users & Roles

### 1. Standard Users (Employees/Staff)
- **Description**: Regular employees or staff members who need IT support
- **Access**: Main IT Support Chatbot interface
- **Capabilities**:
  - Submit support requests in natural language
  - View personal ticket dashboard
  - Receive instant AI-assisted troubleshooting
  - Escalate issues when AI cannot resolve them
  - Track ticket status in real-time

### 2. Department Workers (IT Support Staff)
- **Description**: IT specialists assigned to specific departments (Network, Identity, Endpoint, Business Apps)
- **Access**: Department-specific dashboard with filtered ticket views
- **Capabilities**:
  - View tickets assigned to their department
  - Accept tickets to take ownership
  - Update ticket status and add notes
  - View Jira integration with corporate project management tools
  - Monitor department-specific performance metrics

## 🔄 Complete User Workflow

### 👥 User Role 1: Standard User (Employee)

1. **Initiate Support**: 
   - User opens the chat widget and describes their IT issue in natural language
   - Example: "I cannot access the staging database"

2. **AI Initial Analysis**:
   - System checks predefined FAQs for quick resolutions
   - If no match, converts message to vector embeddings and searches Qdrant vector database
   - Retrieves relevant knowledge base articles based on semantic similarity

3. **AI Response**:
   - Provides solution if found in FAQs or knowledge base
   - If no confident match, responds "I do not know" and offers ticket escalation
   - Analyzes context to determine appropriate department for escalation

4. **Ticket Creation**:
   - System creates a ticket in MongoDB with:
     - Title and description
     - Department classification
     - Status: "pending_analysis"
     - User ID association
     - Created timestamp

5. **AI Ticket Analysis** (Background Process):
   - Runs AI analysis to extract structured information:
     - Category (bug, feature_request, access_issue, question)
     - Priority (low, medium, high, critical)
     - Affected system
     - Tags
     - Suggestions
   - Searches for similar tickets in vector database
   - Updates ticket with analysis results and changes status to "open"

6. **User Experience**:
   - User receives AI response with solution or escalation option
   - If escalation triggered, user sees "Raise Ticket" button
   - User can click to create ticket and receive confirmation

### 👥 User Role 2: Department Worker (IT Specialist)

1. **Ticket Assignment**:
   - System automatically routes ticket to appropriate department queue
   - Department worker receives notification of new ticket

2. **Ticket Review**:
   - Worker views ticket details including:
     - AI preliminary analysis
     - Priority level
     - Department classification
     - Similar tickets
     - Suggestions

3. **Ticket Acceptance**:
   - Worker clicks "Accept" button on ticket
   - System:
     - Fetches worker's email from Clerk authentication
     - Creates Jira issue if configured
     - Updates ticket status to "in_progress"
     - Assigns worker as assignee
     - Updates Jira issue key reference

4. **Ticket Resolution**:
   - Worker updates ticket status as they work on it
   - System syncs status with Jira via webhooks
   - User's personal dashboard updates in real-time

5. **Ticket Completion**:
   - Worker marks ticket as "resolved" in Jira or system
   - System syncs status back to MongoDB
   - User receives notification of completion

## 🧩 Technical Architecture

### Frontend (Next.js 16)
- **Framework**: Next.js 16 (App Router)
- **Authentication**: Clerk (RBAC with department roles)
- **Styling**: Tailwind CSS + Framer Motion
- **Features**:
  - Conversational chat interface
  - Department-specific dashboards
  - Real-time ticket status updates
  - Jira integration

### Backend (Express.js)
- **Framework**: Express.js with TypeScript
- **Authentication**: JWT verification via Clerk
- **Rate Limiting**: 
  - Global: 100 requests/15 minutes/IP
  - AI endpoints: 20 requests/minute
- **Security**:
  - Helmet headers
  - CORS restrictions
  - Input sanitization
  - Parameter pollution prevention
- **Endpoints**:
  - `/chat` - AI conversation endpoint
  - `/tickets` - Ticket management
  - `/tickets/:id/accept` - Ticket acceptance

### AI & Machine Learning
- **LLM**: Google Gemini (gemini-1.5-flash-lite-latest)
- **Embeddings**: Google GenAI Embeddings
- **Vector Database**: Qdrant (Cosine distance, 768 dimensions)
- **Workflow**: LangChain + LangGraph for multi-agent orchestration

### Data Storage
- **MongoDB**: Ticket metadata, user associations, status tracking
- **Qdrant**: 
  - kb_embeddings (knowledge base articles)
  - ticket_embeddings (ticket analysis vectors)
- **Redis**: 
  - Chat history caching (24-hour TTL)
  - Ticket cache (60-second TTL)

## 🔄 End-to-End Workflow Summary

1. **User**: Describes issue in chat
2. **AI**: Checks FAQs → Vector search → Provides solution or escalates
3. **System**: Creates ticket in MongoDB if escalated
4. **AI**: Analyzes ticket in background (category, priority, etc.)
5. **Department**: Worker accepts ticket → Jira sync → Resolution
6. **User**: Receives real-time updates on ticket status

## 📌 Key Features

- **AI-Powered Resolution**: 99% resolution rate for common issues
- **Intelligent Routing**: Automatic department classification and assignment
- **Jira Integration**: Seamless ticket synchronization with corporate Jira
- **Real-time Updates**: Live status updates across all interfaces
- **Multi-Channel Support**: Web-based interface with mobile responsiveness
- **Analytics**: Performance metrics and anomaly detection

## 💡 User Benefits

- **Employees**: Faster issue resolution without waiting for human support
- **IT Staff**: Reduced manual triage workload and better prioritization
- **Organizations**: Lower support costs, improved employee satisfaction, consistent IT service delivery

## 🛠️ Technical Stack

| Layer | Technology |
|-------|------------|
| Frontend | Next.js 16, React, Tailwind CSS, Framer Motion |
| Auth | Clerk (RBAC, SSO) |
| Backend | Express.js, TypeScript, Node.js |
| Database | MongoDB (Motor), Qdrant, Redis |
| AI | Google Gemini, Google GenAI Embeddings |
| DevOps | Docker, CI/CD pipelines, environment variables |

This detailed description covers all aspects of the Frigga Cloud Labs platform, including user roles, complete workflows from start to end, technical architecture, and key features.