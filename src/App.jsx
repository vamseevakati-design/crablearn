import { Fragment, Suspense, lazy, useMemo, useState, useEffect, useRef } from "react";
import { Users, GraduationCap, CalendarDays, GitBranch, Inbox, ShieldCheck, Wallet, BellRing, Wrench, Sparkles, RefreshCw, LayoutDashboard, Video, CalendarPlus, History, LogOut, ArrowRight, ArrowUpRight, Globe, PlayCircle, Clock3, Presentation, Settings, Eye, EyeOff } from "lucide-react";
import AccountsPage from "./AccountsPage";
import ErrorBoundary from "./ErrorBoundary";
import JunnuRoom from "./JunnuRoom";
import NotificationInbox from "./NotificationInbox";
import PushNotificationControls from "./PushNotificationControls";
import AdminPushCenter from "./AdminPushCenter";
import AdminAccountEditModal from "./AdminAccountEditModal";
import AdminAddAccountModal from "./AdminAddAccountModal";
import AdminOffboardModal from "./AdminOffboardModal";
import { addCountryCode, countryCodes } from "./countryCodes";
import { isValidPhoneValue } from "./formControls";
import RegistrationFields from "./RegistrationFields";
import CallbackForm from "./CallbackForm";
import { unregisterCurrentDeviceForLogout } from "./services/pushNotificationService";
import {
  googleAuthErrorMessage,
  isGoogleSignInConfigured,
  readGoogleRedirectCredential,
  signInWithGoogleAccount
} from "./services/googleAuth";

const JunnuLargeRoom = lazy(() => import("./JunnuLargeRoom"));

const subjectGroups = [
  {
    name: "School Boards",
    subjects: ["CBSE Class 10th", "CBSE Class 12th", "State Board", "LKG to 5th"]
  },
  {
    name: "Competitive Exams",
    subjects: ["IIT JEE", "IIT JEE Notes", "NEET", "NEET Notes", "Olympiad", "Test Series"]
  },
  {
    name: "School Preparation",
    subjects: ["Class 6th", "Class 7th", "Class 8th", "Class 9th", "Class 11th"]
  },
  {
    name: "Government Exams",
    subjects: ["UPSC", "Railway Exams", "SSC Exams", "Banking (IBPS/PO)", "Other Govt Exams"]
  },
  {
    name: "Special Programs",
    subjects: ["Live One to One", "Home Tuition", "Practice Quiz"]
  },
  {
    name: "Academics",
    subjects: ["Computer Science", "CS Study Notes"]
  }
];

const featureList = [
  "Personalized one-on-one academic tutoring",
  "Home tuition or live online classes",
  "Expert and verified educators",
  "CBSE, ICSE, and State Boards"
];

const workItems = [
  "Personalized learning with real-time feedback",
  "Fewer distractions than a crowded classroom",
  "Faster academic growth and confidence",
  "Flexible scheduling and 1-to-1 doubt clearing",
  "Learning plan crafted for each student",
  "Qualified educators at home in one click"
];

const proofStats = [
  { value: "1 : 1", label: "live tutoring" },
  { value: "1 : Many", label: "live classes" },
  { value: "K–12+", label: "global academy" }
];

const trustBadges = [
  "Global online academy",
  "K–12 & beyond",
  "Live 1-to-1 tutoring",
  "Live 1-to-many classes",
  "Verified educators worldwide"
];

const focusCards = [
  { icon: "🎯", title: "Personalised Focus", text: "Every class is tailored to your learning speed & needs.", cta: "1-on-1 Classes →" },
  { icon: "🧠", title: "Concept Clarity", text: "Understand topics deeply with 1-on-1 expert guidance.", cta: "Clear My Doubts →" },
  { icon: "⚡", title: "Fast Progress", text: "Track improvement and get instant feedback.", cta: "Prep for Exams →" },
  { icon: "📚", title: "Exam Ready", text: "Stay ahead with board-specific and competitive prep.", cta: "Boost My Skills →" }
];

const programCards = [
  { title: "Classes LKG - 3", text: "Specially crafted early learning program for young minds", cta: "Book a Free Demo", href: "#contact" },
  { title: "Classes 4 - 12", text: "Book educator for any Board class", cta: "Explore More", href: "#contact" },
  { title: "IIT-JEE", text: "You can select and book your personal educator for JEE Exam", cta: "Explore JEE", href: "#contact" },
  { title: "NEET", text: "You can select and book your personal educator for NEET Exam", cta: "Explore NEET", href: "#contact" },
  { title: "Govt Job Exams", text: "You can select and book your personal educator for SSC, RRB, Banking, and other Govt Job Exams", cta: "Explore More Exams", href: "#contact" },
  { title: "UPSC", text: "Book your personal educator to succeed in your dream IAS and other UPSC exams", cta: "Explore UPSC", href: "#contact" },
  { title: "Defence Exams", text: "Book your personal educator for NDA, CDS, and other Defence Exams.", cta: "Explore More Exams", href: "#contact" },
  { title: "Sainik School", text: "Book your personal educator for Sainik School Entrance Exams.", cta: "Book Now", href: "#contact" }
];

const excellenceCards = [
  { title: "Our Educational Excellence in Personalized Learning", text: "Discover our commitment to top-notch solutions for learners and educators." },
  { title: "Building Bridges Through Personalized Learning", text: "Empowering students from all backgrounds with one-on-one guidance, Crab Learn connects knowledge, confidence, and academic growth, right from the comfort of your home." },
  { title: "Innovating Home Tuition for Tomorrow", text: "From Class 1 to 12, our expert tutors use modern teaching tools, custom learning plans, and real-time feedback to make learning personal, effective, and future-ready." },
  { title: "Navigating the Future of Education", text: "We are leading the way in shaping personalized education." }
];

const easySteps = [
  { title: "Find your perfect Educator match", text: "Search profiles of educators across all subjects. Everything from grades, prices, reviews, and more—checked and verified for your peace of mind." },
  { title: "Meet your perfect educator", text: "Shortlist your perfect match, then connect via the Crab Learn site. Booking is simple, secure, and convenient—online or in person!" },
  { title: "Know you’re safeguarded", text: "You’re backed by Crab Learn’s money-back guarantee and platform protections. We focus on your safety, so you can focus on learning!" }
];

const advantages = [
  { title: "Conceptual clarity through visualisation", text: "Visual explanations and 1-on-1 doubt clearing until the topic sticks." },
  { title: "Verified and High-Quality Teachers", text: "Screened educators for school boards and competitive tracks." },
  { title: "Wide Range of Subjects and Levels", text: "LKG to Class 12, JEE, NEET, Olympiad, and selected government exams." }
];

const benefits = [
  { title: "Easy to Use", text: "Easy-to-use platform with a simple and intuitive interface." },
  { title: "Intuitive to Operate", text: "Simple and intuitive interface for parents, students, and teachers." },
  { title: "Flexible to Administer", text: "Flexible admin tools for approvals, live links, and fee tracking." },
  { title: "Friendly to Manage", text: "User-friendly management system with weekly reports." },
  { title: "Powerful to Scale", text: "Scalable platform for growth — from one child to a full class roster." },
  { title: "Affordable to Own", text: "Affordable pricing for 1-on-1 plans without unused batch fees." }
];

const howSteps = [
  { n: "01", title: "Expert Tutor Selection", text: "We match you with 2–3 vetted tutors for trial sessions." },
  { n: "02", title: "Personalized Teaching Plan", text: "Includes structured modules, performance tracking dashboards, and smart suggestions." },
  { n: "03", title: "Continuous Improvement", text: "Weekly progress reports, parent–tutor feedback reviews, and live chat support." },
  { n: "04", title: "Celebrate Milestones", text: "Report cards, confidence check-ins, and customized awards help maintain high motivation." }
];

const faqs = [
  { q: "How does Crab Learn connect educators and learners for tutoring?", a: "Share the class, board, and home-or-online preference. We shortlist verified educators for a trial, then you book the match that fits." },
  { q: "Can students choose their preferred educators for home tuition?", a: "Yes. After a trial you can continue with that educator or ask us to suggest another." },
  { q: "What types of tuition classes are available on Crab Learn?", a: "Home tuition, live 1-on-1 online classes, board exam prep, JEE, NEET, Olympiad, and selected government-exam tracks." },
  { q: "How can educators join Crab Learn and offer tutoring services?", a: "Use teacher login after approval, or send a callback request as Become educator and our team will follow up." },
  { q: "What should I do if I encounter technical issues or need help finding home tutors?", a: "Use Book an educator on this page or Sign in if you already have an account. We call back with options." },
  { q: "Is Crab Learn safe for children?", a: "Yes. Live class links open only after approved login. Unapproved accounts cannot join sessions." },
  { q: "What boards do you support?", a: "CBSE, ICSE, and state boards from LKG to Class 12, plus foundation and competitive streams." },
  { q: "Can I choose between online and home tuition?", a: "Yes. Pick home tuition or live online 1-on-1 when you request a callback." },
  { q: "How do I track my child’s performance?", a: "The student portal shows class links, fee status, and weekly progress. Parents can share the same account visibility." }
];

const adminFeatures = [
  "Manage students and approvals",
  "Schedule classes",
  "Fee management",
  "View reports and analytics",
  "Manage callback requests",
  "Map students with educators",
  "Schedule o2o and o2m calls",
  "System settings"
];

const adminQuickStats = [
  { value: "2.5k+", label: "Active students" },
  { value: "180+", label: "Weekly classes" }
];

const taglines = [
  "Your Personalized Home Tuition Hub",
  "The Best Platform For Students",
  "Book an Educator for home tuition",
  "One-on-One Live Learning"
];

const defaultCategory = subjectGroups[0].name;

const syllabusLinks = [
  "CBSE Syllabus (1st to 12th)",
  "CBSE (LKG to 5th)",
  "Class 6th to 9th and 11th",
  "CBSE Board Exams (10th & 12th)",
  "Prepare for your exam with us"
];

const moreLinks = [
  { label: "Featured courses", href: "#featured" },
  { label: "How it works", href: "#workflow" },
  { label: "Benefits", href: "#benefits" },
  { label: "Practice Quiz", href: "#practice-quiz" },
  { label: "Explore Home Tuition", href: "#about" },
  { label: "Live one to one Classes", href: "#courses" },
  { label: "Become Educator", href: "#become-educator" },
  { label: "Book Educator", href: "#book-educator" }
];

const educatorSteps = [
  { n: "1", icon: "+", title: "Step 1: Register", text: "The first step to joining is signing up with your Google account or manually filling out the registration form." },
  { n: "2", icon: "☰", title: "Step 2: Complete Your Profile", text: "Fill in your personal details, teaching qualifications, and previous experience." },
  { n: "3", icon: "▶", title: "Step 3: Submit a Demo Video", text: "Upload a short video showcasing your teaching skills and subject expertise." },
  { n: "4", icon: "✓", title: "Step 4: Verification", text: "Our team will review your profile, experience, and demo video for approval." },
  { n: "5", icon: "▣", title: "Step 5: Access Your Dashboard", text: "Once approved, you will get access to your dashboard to start your teaching journey with us as an educator on Crab Learn." },
  { n: "6", icon: "★", title: "Step 6: Start Earning", text: "Once approved, start teaching and earning on Crab Learn." }
];

const educatorWhyCards = [
  { icon: "◷", title: "Flexible Opportunities", text: "Work on your own schedule. Teach full-time or part-time while making a meaningful impact." },
  { icon: "↑", title: "Seamless Content Upload", text: "Use our user-friendly dashboard to upload quality educational content for students worldwide." },
  { icon: "👍", title: "Earnings Based on Quality", text: "High-quality content approval processes will reward your passion and recognition." },
  { icon: "💡", title: "Innovative Teaching Tools", text: "Access advanced features to enhance your teaching methods and engage students more effectively." },
  { icon: "👥", title: "Collaborative Community", text: "Join a vibrant community of educators, sharing ideas, best practices, and tools for success." },
  { icon: "✦", title: "Recognition & Growth", text: "Achieve recognition for your efforts and grow your reputation as an expert educator." }
];

const educatorJobBenefits = [
  "Verified Leads for Home Tutor Jobs",
  "Flexible Part-Time / Full-Time Tutor Jobs",
  "Find Jobs Based on Your Location",
  "Recruitment Assistance",
  "No Registration / Hidden Charges",
  "Get Competitive Pay"
];

const educatorAuthPoints = [
  "Sign up with your email or Google account.",
  "Complete your profile with necessary details.",
  "Verify your email and start tutoring!"
];

const studentJoinPoints = [
  "Sign up with your email and login anytime as student.",
  "Prepare your learning profile with preferred list of topics.",
  "Select and connect with your chosen world class expert.",
  "Unlock your full potential with world-class one-to-one learning session."
];

const studentTutorCards = [
  { icon: "◎", title: "Smart one-one learning", text: "Custom content, focused sessions, and flexible scheduling with your educator." },
  { icon: "⚖", title: "Affordability", text: "Affordable 1-on-1 tutoring sessions without unused batch fees." },
  { icon: "▣", title: "Management system", text: "Track sessions, progress, and class links from one student dashboard." },
  { icon: "🎓", title: "Experienced Tutors", text: "Verified educators for Maths, Science, Coding, boards, and competitive prep." }
];

const studentAdvantages = [
  { icon: "⚖", title: "Affordability" },
  { icon: "🎓", title: "Experienced Tutors" },
  { icon: "▣", title: "Management system" },
  { icon: "✎", title: "Personalized Learning" },
  { icon: "◷", title: "Flexibility of Time" },
  { icon: "⌂", title: "Convenience and Comfort" },
  { icon: "◉", title: "Identity, Privacy & Systems" },
  { icon: "⇄", title: "Two way communication" },
  { icon: "♥", title: "Student-Centric Focus" }
];

const heroScholars = [
  { name: "Dr. Padmaja Vakati", title: "PhD · Biology", image: "/hero/padmaja-murali.jpg", zone: "IST" },
  { name: "Dr. Janani Indrakumar", title: "PhD · Biology", image: "/hero/janani-indrakumar.jpg", zone: "GMT" },
  { name: "Dr. Chithra", title: "PhD · Chemistry", image: "/hero/educator-chithra.jpg", zone: "IST" },
  { name: "Dr. Clement Vivian", title: "PhD · Physics", image: "/hero/educator-clement.jpg", zone: "EST" },
  { name: "Dr. Della", title: "PhD · Mathematics", image: "/hero/educator-della.jpg", zone: "GMT" },
  { name: "Dr. Gaurav Pratheek", title: "PhD · Computer Science", image: "/hero/educator-gaurav.jpg", zone: "PST" },
  { name: "Dr. Jagan", title: "PhD · Mathematics", image: "/hero/educator-jagan.jpg", zone: "JST" },
  { name: "Dr. Lakshmi Priya", title: "PhD · English", image: "/hero/educator-lakshmi.jpg", zone: "AEST" },
  { name: "Dr. Mahalakshmi", title: "PhD · Commerce", image: "/hero/educator-mahalakshmi.jpg", zone: "IST" }
];

const worldTimeZones = [
  { code: "PST", city: "San Francisco", offset: -8 },
  { code: "EST", city: "New York", offset: -5 },
  { code: "GMT", city: "London", offset: 0 },
  { code: "IST", city: "Mumbai", offset: 5.5 },
  { code: "JST", city: "Tokyo", offset: 9 },
  { code: "AEST", city: "Sydney", offset: 10 }
];

const conceptPresentations = [
  {
    id: "brain",
    subject: "Biology",
    title: "How the brain works",
    question: "How does your brain think, remember, and control your body?",
    answer: "Different regions handle movement, memory, senses, and decision-making — and they work together every second.",
    image: "/hero/learn-brain-clean.jpg"
  },
  {
    id: "algebra",
    subject: "Mathematics",
    title: "How algebra works",
    question: "Why can we move numbers and letters across an equation?",
    answer: "Algebra keeps both sides balanced. Whatever you do to one side, you do to the other — until x is clear.",
    image: "/hero/learn-algebra-clean.jpg"
  },
  {
    id: "chemistry",
    subject: "Chemistry",
    title: "How a chemical reaction happens",
    question: "What really happens when substances change into something new?",
    answer: "Atoms rearrange. Bonds break and form, turning reactants into products — often with heat, light, or gas clues.",
    image: "/hero/learn-chemistry-clean.jpg"
  },
  {
    id: "earth",
    subject: "Geography",
    title: "Why Earth is shaped like that",
    question: "Why isn’t our planet flat — and why is it slightly squashed?",
    answer: "Gravity pulls mass toward the center, making Earth nearly a sphere. Spinning slightly flattens the poles.",
    image: "/hero/learn-earth-clean.jpg"
  }
];

function formatZoneClock(offsetHours) {
  const now = new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  const local = new Date(utc + offsetHours * 3600000);
  return local.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

const heroPages = [
  {
    theme: "concept",
    scene: "concept",
    title: "Live Concept Presentations",
    kicker: "See how the brain, algebra, reactions, and Earth really work — then learn live with PhD educators.",
    linkLabel: "Explore Concepts",
    ctaLabel: "Start Learning",
    image: "/hero/learn-earth-clean.jpg",
    portrait: "/hero/padmaja-murali.jpg",
    scholar: "Why is Earth shaped like that?"
  },
  {
    theme: "book",
    scene: "one",
    title: "Learn Live 1-to-1",
    kicker: "Personal coaching with verified PhD scholars & educators — online, anywhere.",
    linkLabel: "Book Your Educator Now",
    ctaLabel: "Book Educator",
    image: "/hero/session-one-practical.jpg",
    portrait: "/hero/padmaja-murali.jpg",
    scholar: "Dr. Padmaja Vakati · PhD Biology"
  },
  {
    theme: "educator",
    scene: "many",
    title: "Teach Live 1-to-Many",
    kicker: "PhD educators host live online classes for K–12 and beyond, worldwide.",
    linkLabel: "Join Crab Learn",
    ctaLabel: "Become Educator",
    image: "/hero/session-many-practical.jpg",
    portrait: "/hero/janani-indrakumar.jpg",
    scholar: "Dr. Janani Indrakumar · PhD Biology"
  }
];

function HeroEduScene({ page }) {
  const scene = page.scene;

  return (
    <div className={`edu-scene edu-scene--photo edu-scene--${scene}`} aria-hidden="true">
      <img className="edu-scene-photo" src={page.image} alt="" loading="eager" />
      <div className="edu-scene-shade" />

      {scene === "concept" ? (
        <div className="edu-live-pill">Live presentation</div>
      ) : null}

      {scene === "one" ? (
        <>
          <div className="edu-photo-card edu-photo-card--main">
            <img src={page.portrait} alt="" />
            <div>
              <strong>1 : 1 Live</strong>
              <span>{page.scholar}</span>
            </div>
          </div>
          <div className="edu-live-pill">Live session</div>
          <span className="edu-pulse-ring" />
        </>
      ) : null}

      {scene === "many" ? (
        <>
          <div className="edu-photo-card edu-photo-card--main">
            <img src={page.portrait} alt="" />
            <div>
              <strong>1 : Many Live</strong>
              <span>{page.scholar}</span>
            </div>
          </div>
          <div className="edu-mini-grid">
            {heroScholars.slice(0, 4).map((scholar) => (
              <img key={scholar.name} src={scholar.image} alt="" />
            ))}
          </div>
          <div className="edu-live-pill">Live classroom</div>
        </>
      ) : null}

      {scene === "global" ? (
        <>
          <div className="edu-zone-rail">
            {worldTimeZones.slice(0, 4).map((zone, index) => (
              <span className={`edu-zone-chip edu-zone-chip--${index}`} key={zone.code}>
                <strong>{zone.code}</strong>
                <em>{formatZoneClock(zone.offset)}</em>
              </span>
            ))}
          </div>
          <div className="edu-photo-card edu-photo-card--main">
            <img src={page.portrait} alt="" />
            <div>
              <strong>Globally connected</strong>
              <span>{page.scholar}</span>
            </div>
          </div>
          <div className="edu-link-nodes">
            {heroScholars.slice(0, 5).map((scholar, index) => (
              <span className={`edu-link-node edu-link-node--${index}`} key={scholar.name}>
                <img src={scholar.image} alt="" />
              </span>
            ))}
          </div>
          <div className="edu-live-pill">Across all time zones</div>
        </>
      ) : null}
    </div>
  );
}

function ConceptPresentationDeck() {
  const [activeId, setActiveId] = useState(conceptPresentations[0].id);
  const active = conceptPresentations.find((item) => item.id === activeId) || conceptPresentations[0];
  const activeIndex = conceptPresentations.findIndex((item) => item.id === active.id);

  const goTo = (index) => {
    const next = (index + conceptPresentations.length) % conceptPresentations.length;
    setActiveId(conceptPresentations[next].id);
  };

  return (
    <section className="concept-deck" id="concept-presentations" aria-label="Concept presentations">
      <div className="concept-deck-head">
        <p className="section-kicker">Live concept presentations</p>
        <h2>See how ideas work — then ask why.</h2>
        <p>PhD educators turn big questions into clear visuals: the brain, algebra, reactions, and the shape of Earth.</p>
      </div>

      <div className="concept-deck-stage">
        <div className="concept-stage-visual">
          <img key={active.id} src={active.image} alt={active.title} />
        </div>
        <div className="concept-stage-copy">
          <span className="concept-stage-subject">{active.subject}</span>
          <p className="concept-stage-question">{active.question}</p>
          <h3>{active.title}</h3>
          <p>{active.answer}</p>
          <div className="concept-stage-controls">
            <button type="button" className="concept-nav-btn" onClick={() => goTo(activeIndex - 1)} aria-label="Previous concept">‹</button>
            <span>{activeIndex + 1} / {conceptPresentations.length}</span>
            <button type="button" className="concept-nav-btn" onClick={() => goTo(activeIndex + 1)} aria-label="Next concept">›</button>
          </div>
        </div>
      </div>

      <div className="concept-topic-rail" role="tablist" aria-label="Concept topics">
        {conceptPresentations.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={item.id === active.id}
            className={`concept-topic${item.id === active.id ? " is-active" : ""}`}
            onClick={() => setActiveId(item.id)}
          >
            <img src={item.image} alt="" />
            <span>
              <strong>{item.title}</strong>
              <em>{item.subject}</em>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function GlobalTimezoneBand() {
  const [clocks, setClocks] = useState(() => (
    worldTimeZones.map((zone) => ({ ...zone, time: formatZoneClock(zone.offset) }))
  ));

  useEffect(() => {
    const tick = () => {
      setClocks(worldTimeZones.map((zone) => ({ ...zone, time: formatZoneClock(zone.offset) })));
    };
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, []);

  return (
    <section className="timezone-band" aria-label="Global time zones">
      <div className="timezone-band-copy">
        <p className="section-kicker">Globally connected</p>
        <h2>Live learning across every time zone.</h2>
        <p>Book 1-to-1 or 1-to-many sessions with educators wherever you are — day or night.</p>
      </div>
      <div className="timezone-band-visual">
        <img src="/hero/global-timezone-map.jpg" alt="World map showing Crab Learn connections across continents" />
        <div className="timezone-clocks">
          {clocks.map((zone) => (
            <article className="timezone-clock" key={zone.code}>
              <strong>{zone.code}</strong>
              <span>{zone.time}</span>
              <small>{zone.city}</small>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

const featuredCourseCards = [
  { title: "Learn Anywhere", text: "Study on the go with our mobile-friendly platform." },
  { title: "Master Your Concepts", text: "Interactive lessons that boost clarity and retention." },
  { title: "Track Your Progress", text: "Weekly reports and parent-visible improvement." }
];

const quizPoints = [
  "Offers a wide range of courses, quizzes, and interactive content for learners of all levels",
  "Focuses on enhancing academic knowledge, professional skills, and personal growth.",
  "Connects you with like-minded individuals and experts, fostering collaboration and knowledge sharing."
];

const trendCards = [
  { title: "Cutting-Edge Personalization", text: "Adaptive systems adjust pace according to each student’s grasp—part of global AI/ML tutoring trends." },
  { title: "Time & Cost-Efficient", text: "No travel time, flexible slots, and bite-size modules make learning efficient and cost-effective." },
  { title: "Trends-Driven Approach", text: "Leading the wave in micro-learning, AI-integrated tutoring, and gamified lessons." },
  { title: "One-on-One, Real Results", text: "Comfortable, distraction-free home environment improves learning focus. Custom attention, academic confidence, and faster concept mastery." }
];

const featuredIn = ["Skill India", "NAPS", "iStart", "Patrika", "Times of India"];

const class12Subjects = ["Mathematics", "Physics", "Chemistry", "Biology", "English", "Hindi", "Business Studies", "Accountancy", "Political Science", "Economics"];
const class11Subjects = ["Mathematics", "Physics", "Chemistry", "Biology", "English", "Hindi", "Business Studies", "Accountancy", "Political Science", "Economics"];
const class10Subjects = ["Mathematics", "Science", "Social Science", "English", "Hindi"];
const cbseClasses = ["CBSE Class - 1", "CBSE Class - 2", "CBSE Class - 3", "CBSE Class - 4", "CBSE Class - 5", "CBSE Class - 6", "CBSE Class - 7", "CBSE Class - 8", "CBSE Class - 9", "CBSE Class - 10", "CBSE Class - 11", "CBSE Class - 12"];
const coursePacks = [
  "Class 12 PCM",
  "Class 12 PCB",
  "Class 12 Commerce",
  "Class 11 PCM",
  "Class 11 PCB Foundation Course",
  "Class 11 Complete Course",
  "Class 10 Complete Course",
  "Class 9 Complete Course",
  "Class 8 Complete Course",
  "Class 7 Complete Course",
  "Class 6 Complete Course"
];
const stateBoards = [
  "Andhra Pradesh Board (BSEAP)",
  "Arunachal Pradesh Board (DSEAP)",
  "Assam Board (SEBA)",
  "Bihar Board (BSEB)",
  "Chhattisgarh Board (CGBSE)",
  "Goa Board (GBSHSE)",
  "Gujarat Board (GSEB)",
  "Haryana Board (BSEH)",
  "Himachal Pradesh (HPBOSE)",
  "Jharkhand Board (JAC)",
  "Karnataka Board (KSEAB)",
  "Kerala Board (KBPE)",
  "Madhya Pradesh Board (MPBSE)",
  "Maharashtra State Board (MSBSHSE)",
  "Manipur Board (BSEM)",
  "Meghalaya Board (MBOSE)",
  "Mizoram Board (MBSE)",
  "Nagaland Board (NBSE)",
  "Punjab Board (PSEB)",
  "Rajasthan Board (RBSE)",
  "Tamil Nadu Board (TNBS)",
  "Telangana Board (BSE Telangana)",
  "Tripura Board (TBSE)",
  "Uttar Pradesh Board (UPMSP)",
  "Uttarakhand Board (UBSE)",
  "West Bengal Board (WBBSE)",
  "Odisha Board (BSE Odisha)"
];
const cbseSamplePapers = [
  "CBSE Sample Papers For Class-8",
  "CBSE Sample Papers For Class-9",
  "CBSE Sample Papers For Class-10",
  "CBSE Sample Papers For Class-11",
  "CBSE Sample Papers For Class-12"
];
const icseSamplePapers = [
  "ICSE Sample Papers For Class-8",
  "ICSE Sample Papers For Class-9",
  "ICSE Sample Papers For Class-10",
  "ICSE Sample Papers For Class-11",
  "ICSE Sample Papers For Class-12"
];
const studyMaterial = [
  "Roman Numerals",
  "CBSE",
  "Math Formulas",
  "CBSE Sample Papers",
  "CBSE Sample Question Papers",
  "CBSE Previous Year Questions",
  "CBSE Previous Year Question Papers",
  "ICSE Sample Papers",
  "ICSE Previous Year Questions",
  "ICSE Previous Year Question Papers"
];
const mathsFormulas = [
  "Maths Formula For Class 6",
  "Maths Formula For Class 7",
  "Maths Formula For Class 8",
  "Maths Formula For Class 9",
  "Maths Formula For Class 10",
  "Maths Formula For Class 11",
  "Maths Formula For Class 12"
];
const previousYearPapers = [
  "ICSE Previous Year Question Papers",
  "ICSE Previous Year Question Papers For Class-10",
  "ISC Previous Year Question Papers For Class-12",
  "CBSE Previous Year Question Papers",
  "CBSE Previous Year Question Papers For Class-10",
  "CBSE Previous Year Question Papers For Class-12"
];

const signInProfiles = {
  student: {
    label: "Student",
    badgeText: "student / admin",
    identifierLabel: "Username or Phone Number",
    identifierPlaceholder: "Enter username or registered phone number",
    passwordPlaceholder: "Enter your password",
    extraLabel: "Class / Grade (optional)",
    extraPlaceholder: "Example: Grade 9",
    welcomeTitle: "Student sign in"
  },
  teacher: {
    label: "Teacher",
    badgeText: "teacher",
    identifierLabel: "Teacher ID or Phone Number",
    identifierPlaceholder: "Enter teacher ID or phone number",
    passwordPlaceholder: "Enter teacher password",
    extraLabel: "Subject / Department (optional)",
    extraPlaceholder: "Example: Mathematics",
    welcomeTitle: "Teacher sign in"
  },
  engineer: {
    label: "Engineer",
    badgeText: "engineer",
    identifierLabel: "Engineer Email or Username",
    identifierPlaceholder: "Enter email or username",
    passwordPlaceholder: "Enter engineer password",
    extraLabel: "Team / Project (optional)",
    extraPlaceholder: "Example: LMS Platform",
    welcomeTitle: "Engineer sign in"
  },
  accounts: {
    label: "Accounts",
    badgeText: "accounts / admin",
    identifierLabel: "Accounts Username or Phone Number",
    identifierPlaceholder: "Enter accounts username or registered phone number",
    passwordPlaceholder: "Enter accounts password",
    extraLabel: "Department / Desk (optional)",
    extraPlaceholder: "Example: Fee reports",
    welcomeTitle: "Enter your accounts credentials"
  },
  admin: {
    label: "Admin",
    badgeText: "admin",
    identifierLabel: "Admin ID or Phone Number",
    identifierPlaceholder: "Enter admin phone number",
    passwordPlaceholder: "Enter admin password",
    extraLabel: "Desk / Team (optional)",
    extraPlaceholder: "Example: Operations",
    welcomeTitle: "Admin sign in"
  },
  supervisor: {
    label: "Supervisor",
    badgeText: "supervisor",
    identifierLabel: "Supervisor ID or Phone Number",
    identifierPlaceholder: "Enter supervisor phone number",
    passwordPlaceholder: "Enter supervisor password",
    extraLabel: "Desk / Team (optional)",
    extraPlaceholder: "Example: Review desk",
    welcomeTitle: "Supervisor sign in"
  }
};

const teacherPhoneRoleOverrides = {
  "9787001217": "teacher"
};

function CountryPhoneField({ id, label, name, value, defaultValue, onChange, placeholder }) {

  return (
    <>
      <label htmlFor={id}>{label}<span>*</span></label>
      <div className="country-phone-field">
        <select name="countryCode" defaultValue="+91" aria-label="Country code">
          {countryCodes.map((country) => <option key={country.value} value={country.value}>{country.label}</option>)}
        </select>
        <input id={id} name={name} type="text" value={value} defaultValue={value === undefined ? defaultValue : undefined} onChange={onChange} placeholder={placeholder} required />
      </div>
    </>
  );
}

const signInRoutes = {
  student: "/Student portal",
  teacher: "/Teacher portal",
  engineer: "/Engineer portal",
  accounts: "/Accounts",
  admin: "/Admin portal",
  supervisor: "/Supervisor portal"
};

const PORTAL_SESSION_KEY = "crablearn-portal-session";

function readPortalSession() {
  try {
    const stored = window.sessionStorage.getItem(PORTAL_SESSION_KEY);
    const session = stored ? JSON.parse(stored) : null;
    return session?.user && (session?.password || session?.sessionToken) ? session : null;
  } catch (_error) {
    return null;
  }
}

function readPendingDirectRoom() {
  try {
    const room = String(new URLSearchParams(window.location.search).get("room") || "").trim();
    return /^Direct-\d+$/i.test(room) ? room : "";
  } catch (_error) {
    return "";
  }
}

function isEducatorJoinPath(pathname) {
  const normalizedPath = decodeURIComponent(String(pathname || "")).trim().toLowerCase().replace(/\/+$/, "");
  return normalizedPath.endsWith("become educator") || normalizedPath.endsWith("become-educator");
}

function isStudentJoinPath(pathname) {
  const normalizedPath = decodeURIComponent(String(pathname || "")).trim().toLowerCase().replace(/\/+$/, "");
  return normalizedPath.endsWith("join student") || normalizedPath.endsWith("join-student");
}

function isQuizPath(pathname) {
  const normalizedPath = decodeURIComponent(String(pathname || "")).trim().toLowerCase().replace(/\/+$/, "");
  return normalizedPath.endsWith("practice quiz") || normalizedPath.endsWith("practice-quiz");
}

function isBookEducatorPath(pathname) {
  const normalizedPath = decodeURIComponent(String(pathname || "")).trim().toLowerCase().replace(/\/+$/, "");
  return normalizedPath.endsWith("book educator") || normalizedPath.endsWith("book-educator");
}

function isEducatorAuthPath(pathname) {
  const normalizedPath = decodeURIComponent(String(pathname || "")).trim().toLowerCase().replace(/\/+$/, "");
  return normalizedPath.endsWith("educator login") || normalizedPath.endsWith("educator-login");
}

function getPublicScreenFromPath(pathname) {
  if (isEducatorJoinPath(pathname)) {
    return "become-educator";
  }
  if (isQuizPath(pathname)) {
    return "practice-quiz";
  }
  if (isBookEducatorPath(pathname)) {
    return "book-educator";
  }
  if (getRoleFromPathname(pathname)) {
    return "login";
  }
  return "home";
}

function getRoleFromPathname(pathname) {
  if (isEducatorJoinPath(pathname) || isQuizPath(pathname) || isBookEducatorPath(pathname)) {
    return null;
  }
  if (isEducatorAuthPath(pathname)) {
    return "teacher";
  }
  if (isStudentJoinPath(pathname)) {
    return "student";
  }
  const normalizedPath = decodeURIComponent(String(pathname || "")).trim().toLowerCase();
  if (normalizedPath.endsWith("student portal")) {
    return "student";
  }
  if (normalizedPath.endsWith("teacher portal")) {
    return "teacher";
  }
  if (normalizedPath.endsWith("admin portal")) {
    return "admin";
  }
  if (normalizedPath.endsWith("supervisor portal")) {
    return "supervisor";
  }
  if (normalizedPath.endsWith("engineer portal")) {
    return "engineer";
  }
  if (normalizedPath.endsWith("accounts")) {
    return "accounts";
  }
  return null;
}

const PORTAL_VIEW_SCREENS = {
  classes: "dashboard",
  classroom: "live",
  schedule: "schedule",
  history: "history",
  security: "security"
};

const PORTAL_SCREEN_VIEWS = {
  dashboard: "classes",
  live: "classroom",
  schedule: "schedule",
  history: "history",
  security: "security"
};

function getPortalViewScreen(search = "") {
  try {
    const view = new URLSearchParams(search || "").get("view");
    return PORTAL_VIEW_SCREENS[view] || null;
  } catch (_error) {
    return null;
  }
}

function getPortalPathForRole(role = "student") {
  return encodeURI(signInRoutes[role] || signInRoutes.student);
}

function getPrivilegedPortalRole(role) {
  return String(role || "").trim().toLowerCase() === "supervisor" ? "supervisor" : "admin";
}

function getPortalSearchForScreen(screen, privileged = false) {
  const view = PORTAL_SCREEN_VIEWS[screen];
  if (!view) {
    return "";
  }
  if (screen === "dashboard" && !privileged) {
    return "";
  }
  return `?view=${view}`;
}

const PORTAL_WORKSPACE_SCREENS = ["dashboard", "live", "schedule", "history", "security"];

function lastPortalViewKey(role, userId) {
  return `crablearn-last-portal-view:${role}:${userId || ""}`;
}

function readLastPortalView(role, userId) {
  try {
    const stored = window.sessionStorage.getItem(lastPortalViewKey(role, userId));
    if (PORTAL_WORKSPACE_SCREENS.includes(stored)) {
      return stored;
    }
  } catch (_error) {
    // Fall back to Classes when storage is unavailable.
  }
  return "dashboard";
}

const ADMIN_WORKSPACE_TAB_IDS = ["people", "classes", "mappings", "requests", "approvals", "push", "accounts", "tools"];

function getAdminTabFromSearch(search = "") {
  try {
    const tab = new URLSearchParams(search || "").get("tab");
    return ADMIN_WORKSPACE_TAB_IDS.includes(tab) ? tab : "people";
  } catch (_error) {
    return "people";
  }
}

function getAdminTabUrl(tab, role = "admin") {
  const portalRole = ["admin", "supervisor"].includes(String(role || "").toLowerCase())
    ? String(role).toLowerCase()
    : "admin";
  return `${getPortalPathForRole(portalRole)}${tab && tab !== "people" ? `?tab=${tab}` : ""}`;
}

function lastAdminViewKey(userId) {
  return `crablearn-last-admin-view:${userId || ""}`;
}

function RoleArtEducator() {
  return (
    <svg className="role-art" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="62" r="46" fill="#f5c518" />
      <circle cx="60" cy="42" r="14" fill="#c4a574" />
      <path d="M42 48c4-16 32-16 36 0 1 6-6 10-18 10s-19-4-18-10z" fill="#5b3a2a" />
      <path d="M38 78c4-16 40-16 44 0v18H38z" fill="#7dd3fc" />
      <path d="M36 86h48v22c0 6-8 10-24 10s-24-4-24-10z" fill="#ea580c" />
      <rect x="68" y="70" width="22" height="16" rx="3" fill="#38bdf8" />
    </svg>
  );
}

function RoleArtStudent() {
  return (
    <svg className="role-art" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="62" r="46" fill="#fde68a" />
      <rect x="22" y="86" width="76" height="10" rx="2" fill="#a8a29e" />
      <rect x="28" y="78" width="40" height="10" rx="2" fill="#7c3aed" />
      <circle cx="58" cy="44" r="13" fill="#e8b896" />
      <path d="M44 50c3-12 26-12 30 2-8 6-22 6-30-2z" fill="#1c1917" />
      <path d="M42 70c6-12 32-12 38 2v16H42z" fill="#ef4444" />
      <path d="M40 82h44v14H40z" fill="#ea580c" />
      <rect x="70" y="64" width="22" height="14" rx="2" fill="#111827" />
    </svg>
  );
}

function formatPortalRoleLabel(role) {
  const normalized = String(role || "").trim().toLowerCase();
  if (!normalized) return "User";
  if (normalized === "teacher") return "Educator";
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function isPrivilegedAccount(role) {
  return ["admin", "supervisor"].includes(String(role || "").trim().toLowerCase());
}

function canViewAccounts(role) {
  return ["accounts", "admin", "supervisor"].includes(String(role || "").trim().toLowerCase());
}

function formatClassWhen(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value || "");
  }
  return date.toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit"
  });
}

function classJoinState(session, now = Date.now(), role = "") {
  const status = String(session?.status || "scheduled").toLowerCase();
  const actor = String(role || "").toLowerCase();
  const canHost = ["teacher", "admin", "supervisor"].includes(actor);
  if (status === "cancelled") {
    return { key: "cancelled", label: "Cancelled", canJoin: false };
  }
  const start = new Date(session?.starts_at).getTime();
  const durationMin = Math.max(15, Number(session?.duration_min) || 45);
  const endAt = Number.isFinite(start) ? start + durationMin * 60 * 1000 : null;
  const started = Boolean(session?.started_at) || status === "live" || status === "done";
  const windowOver = endAt !== null && now > endAt;
  if (status === "done" || (started && windowOver)) {
    return { key: "ended", label: "Completed", canJoin: false };
  }
  if (!Number.isFinite(start)) {
    return { key: "live", label: "Join", canJoin: true };
  }
  const openAt = start - 15 * 60 * 1000;
  if (actor === "student" && now <= endAt) {
    return {
      key: now < openAt ? "upcoming" : "live",
      label: now < openAt ? "Scheduled" : "Join",
      canJoin: true,
      joinLabel: "Join scheduled class"
    };
  }
  if (now < openAt) {
    return { key: "upcoming", label: "Upcoming", canJoin: canHost, joinLabel: "Start early" };
  }
  if (now <= endAt) {
    return { key: "live", label: "Join", canJoin: true };
  }
  return { key: "expired", label: "Expired", canJoin: false };
}

function sessionParticipantNames(session) {
  const names = (people) => (
    [...new Set((people || []).filter(Boolean).map((person) => person.full_name).filter(Boolean))].join(", ")
    || "Unassigned"
  );
  return {
    students: names([session?.student, ...(session?.students || [])]),
    teachers: names([session?.teacher, ...(session?.teachers || [])])
  };
}

function sessionParticipantCount(session) {
  if (!session) {
    return 0;
  }
  const ids = new Set();
  for (const list of [session.participant_ids, session.student_ids, session.teacher_ids]) {
    if (Array.isArray(list)) {
      list.forEach((value) => {
        const id = Number(value);
        if (Number.isFinite(id) && id > 0) {
          ids.add(id);
        }
      });
    }
  }
  if (ids.size) {
    return ids.size;
  }
  for (const value of [session.student_id, session.teacher_id, session.host_id]) {
    const id = Number(value);
    if (Number.isFinite(id) && id > 0) {
      ids.add(id);
    }
  }
  if (ids.size) {
    return ids.size;
  }
  const names = new Set();
  for (const person of [session.student, session.teacher, ...(session.students || []), ...(session.teachers || [])]) {
    const key = String(person?.full_name || person?.id || "").trim();
    if (key) {
      names.add(key);
    }
  }
  return names.size;
}

function classCountForUser(user, classes) {
  const id = Number(user?.id);
  const role = String(user?.role || "").trim().toLowerCase();
  if (!Number.isFinite(id) || !["student", "teacher"].includes(role)) {
    return 0;
  }
  return (classes || []).filter((session) => {
    const studentIds = [session?.student_id, ...(session?.student_ids || [])].map(Number).filter(Number.isFinite);
    const teacherIds = [session?.teacher_id, session?.host_id, ...(session?.teacher_ids || [])].map(Number).filter(Number.isFinite);
    return role === "student" ? studentIds.includes(id) : teacherIds.includes(id);
  }).length;
}

function normalizeDirectoryName(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function directoryNamesMatch(left, right) {
  const leftName = normalizeDirectoryName(left);
  const rightName = normalizeDirectoryName(right);
  if (!leftName || !rightName) {
    return false;
  }
  if (leftName === rightName) {
    return true;
  }
  const leftTokens = leftName.split(" ");
  const rightTokens = rightName.split(" ");
  const shorter = leftTokens.length <= rightTokens.length ? leftTokens : rightTokens;
  const longer = leftTokens.length <= rightTokens.length ? rightTokens : leftTokens;
  if (!shorter.length || (shorter.length === 1 && shorter[0].length < 3)) {
    return false;
  }
  return shorter.every((token, index) => longer[index] === token);
}

function uniqueDirectoryNames(values) {
  return [...new Set((values || []).map((value) => String(value || "").trim()).filter(Boolean))];
}

function isAccountsSummaryName(value) {
  return /^(CMC|COC|TEC)\b|CURRENT MONTH CLASS|CARRY OVER CLASSES|TOTAL ELIGIBLE CLASS/i.test(String(value || "").trim());
}

function formatAdminDisplayLabel(value) {
  const text = String(value || "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!text) {
    return "—";
  }
  return text.split(" ").map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()).join(" ");
}

function normalizeMeetingKind(value) {
  const key = String(value || "").trim().toLowerCase().replace(/[_\s-]+/g, "");
  return ["m2m", "o2m", "manytomany"].includes(key) ? "o2m" : "o2o";
}

function formatMeetingModeLabel(value) {
  const raw = String(value ?? "").trim();
  if (!raw) {
    return "o2o";
  }
  const key = raw.toLowerCase().replace(/[_\s-]+/g, "");
  if (["o2o", "1to1", "1on1", "onetoone"].includes(key)) {
    return "o2o";
  }
  if (["m2m", "o2m", "manytomany"].includes(key)) {
    return "o2m";
  }
  return raw;
}

function formatAdminModeLabel(value) {
  return formatMeetingModeLabel(value);
}

function buildAdminPeopleRows({ users, roster, classes, assignments }) {
  const accountUsers = (Array.isArray(users) ? users : []).filter((user) => !(
    String(user?.role || "").toLowerCase() === "student" && isAccountsSummaryName(user.full_name)
  ));
  const rosterStudents = (Array.isArray(roster?.students) ? roster.students : []).filter((entry) => !isAccountsSummaryName(entry?.student_name));
  const rosterTeachers = Array.isArray(roster?.teachers) ? roster.teachers : [];
  const rosterMappings = Array.isArray(roster?.mappings) ? roster.mappings : [];
  const classList = Array.isArray(classes) ? classes : [];
  const assignmentList = Array.isArray(assignments) ? assignments : [];

  const authStudentTeachers = new Map();
  const authTeacherStudents = new Map();
  for (const assignment of assignmentList) {
    const studentId = Number(assignment?.student_id);
    const teacherId = Number(assignment?.teacher_id);
    if (Number.isFinite(studentId) && assignment?.teacher?.full_name) {
      if (!authStudentTeachers.has(studentId)) {
        authStudentTeachers.set(studentId, new Set());
      }
      authStudentTeachers.get(studentId).add(assignment.teacher.full_name);
    }
    if (Number.isFinite(teacherId) && assignment?.student?.full_name) {
      if (!authTeacherStudents.has(teacherId)) {
        authTeacherStudents.set(teacherId, new Set());
      }
      authTeacherStudents.get(teacherId).add(assignment.student.full_name);
    }
  }

  const rosterStudentTeachers = new Map();
  const rosterTeacherStudents = new Map();
  for (const mapping of rosterMappings) {
    const studentKey = String(mapping?.student_id || normalizeDirectoryName(mapping?.student_name));
    const teacherKey = String(mapping?.clt_id || normalizeDirectoryName(mapping?.teacher_name));
    if (studentKey && mapping?.teacher_name) {
      if (!rosterStudentTeachers.has(studentKey)) {
        rosterStudentTeachers.set(studentKey, new Set());
      }
      rosterStudentTeachers.get(studentKey).add(mapping.teacher_name);
    }
    if (teacherKey && mapping?.student_name) {
      if (!rosterTeacherStudents.has(teacherKey)) {
        rosterTeacherStudents.set(teacherKey, new Set());
      }
      rosterTeacherStudents.get(teacherKey).add(mapping.student_name);
    }
  }

  const usedRosterStudents = new Set();
  const usedRosterTeachers = new Set();
  const rows = [];

  const displayName = (loginName, rosterName) => {
    const login = String(loginName || "").trim();
    if (login) {
      return login;
    }
    return String(rosterName || "").trim() || "Unnamed account";
  };

  const findRosterMatch = (name, rosterEntries, usedSet) => {
    const index = rosterEntries.findIndex((entry, entryIndex) => {
      if (usedSet.has(entryIndex)) {
        return false;
      }
      return directoryNamesMatch(name, entry?.student_name || entry?.teacher_name);
    });
    if (index < 0) {
      return null;
    }
    usedSet.add(index);
    return rosterEntries[index];
  };

  for (const user of accountUsers) {
    const role = String(user?.role || "").trim().toLowerCase();
    if (role === "student") {
      const rosterEntry = findRosterMatch(user.full_name, rosterStudents, usedRosterStudents);
      const rosterKey = rosterEntry ? String(rosterEntry.student_id || normalizeDirectoryName(rosterEntry.student_name)) : "";
      rows.push({
        key: `login-student-${user.id}`,
        role: "student",
        fullName: displayName(user.full_name, rosterEntry?.student_name),
        status: String(user.status || "approved").toLowerCase(),
        phone: user.phone || "",
        email: user.email || "",
        grade: user.grade || rosterEntry?.grade || "",
        subjects: user.subjects || rosterEntry?.subjects || "",
        dateOfBirth: String(user.dob || rosterEntry?.dob || "").slice(0, 10),
        gender: user.gender || rosterEntry?.gender || "",
        addressLine1: user.address_line1 || rosterEntry?.address_line1 || "",
        addressLine2: user.address_line2 || rosterEntry?.address_line2 || "",
        city: user.city || rosterEntry?.city || "",
        state: user.state || rosterEntry?.state || "",
        country: user.country_code || rosterEntry?.country_code || "",
        postalCode: user.postal_code || rosterEntry?.postal_code || "",
        identifier: rosterEntry?.student_id || "",
        loginUser: user,
        rosterEntry,
        scheduledClasses: classCountForUser(user, classList),
        accountRecords: Number(rosterEntry?.records) || 0,
        mappingNames: uniqueDirectoryNames([
          ...(authStudentTeachers.get(Number(user.id)) || []),
          ...(rosterKey ? (rosterStudentTeachers.get(rosterKey) || []) : [])
        ])
      });
      continue;
    }
    if (role === "teacher") {
      const rosterEntry = findRosterMatch(user.full_name, rosterTeachers, usedRosterTeachers);
      const rosterKey = rosterEntry ? String(rosterEntry.clt_id || normalizeDirectoryName(rosterEntry.teacher_name)) : "";
      rows.push({
        key: `login-teacher-${user.id}`,
        role: "teacher",
        fullName: displayName(user.full_name, rosterEntry?.teacher_name),
        status: String(user.status || "approved").toLowerCase(),
        phone: user.phone || "",
        email: user.email || "",
        qualification: user.qualification || rosterEntry?.qualification || "",
        specialization: user.specialization || rosterEntry?.specialization || "",
        dateOfBirth: String(user.dob || rosterEntry?.dob || "").slice(0, 10),
        gender: user.gender || rosterEntry?.gender || "",
        addressLine1: user.address_line1 || rosterEntry?.address_line1 || "",
        addressLine2: user.address_line2 || rosterEntry?.address_line2 || "",
        city: user.city || rosterEntry?.city || "",
        state: user.state || rosterEntry?.state || "",
        country: user.country_code || rosterEntry?.country_code || "",
        postalCode: user.postal_code || rosterEntry?.postal_code || "",
        identifier: rosterEntry?.clt_id || "",
        loginUser: user,
        rosterEntry,
        scheduledClasses: classCountForUser(user, classList),
        accountRecords: Number(rosterEntry?.records) || 0,
        mappingNames: uniqueDirectoryNames([
          ...(authTeacherStudents.get(Number(user.id)) || []),
          ...(rosterKey ? (rosterTeacherStudents.get(rosterKey) || []) : [])
        ])
      });
      continue;
    }
    rows.push({
      key: `staff-${role || "staff"}-${user.id || user.phone || user.full_name}`,
      role: role || "staff",
      fullName: String(user.full_name || user.phone || "Staff account"),
      status: String(user.status || "approved").toLowerCase(),
      phone: user.phone || "",
      email: user.email || "",
      identifier: "",
      loginUser: user,
      rosterEntry: null,
      scheduledClasses: 0,
      accountRecords: 0,
      mappingNames: []
    });
  }

  rosterStudents.forEach((entry, index) => {
    if (usedRosterStudents.has(index)) {
      return;
    }
    const rosterKey = String(entry?.student_id || normalizeDirectoryName(entry?.student_name));
    rows.push({
      key: `roster-student-${rosterKey}-${index}`,
      role: "student",
      fullName: String(entry?.student_name || "Unnamed roster student"),
      status: entry?.directory_status === "exited" ? "exited" : "roster",
      phone: entry?.phone || "",
      email: entry?.email || "",
      qualification: "",
      specialization: "",
      grade: entry?.grade || "",
      subjects: entry?.subjects || "",
      dateOfBirth: String(entry?.dob || "").slice(0, 10),
      gender: entry?.gender || "",
      addressLine1: entry?.address_line1 || "",
      addressLine2: entry?.address_line2 || "",
      city: entry?.city || "",
      state: entry?.state || "",
      country: entry?.country_code || "",
      postalCode: entry?.postal_code || "",
      identifier: entry?.student_id || "",
      loginUser: null,
      rosterEntry: entry,
      scheduledClasses: 0,
      accountRecords: Number(entry?.records) || 0,
      mappingNames: uniqueDirectoryNames([...(rosterStudentTeachers.get(rosterKey) || [])])
    });
  });

  rosterTeachers.forEach((entry, index) => {
    if (usedRosterTeachers.has(index)) {
      return;
    }
    const rosterKey = String(entry?.clt_id || normalizeDirectoryName(entry?.teacher_name));
    rows.push({
      key: `roster-teacher-${rosterKey}-${index}`,
      role: "teacher",
      fullName: String(entry?.teacher_name || "Unnamed roster educator"),
      status: entry?.directory_status === "exited" ? "exited" : "roster",
      phone: entry?.phone || "",
      email: entry?.email || "",
      qualification: entry?.qualification || "",
      specialization: entry?.specialization || "",
      dateOfBirth: String(entry?.dob || "").slice(0, 10),
      gender: entry?.gender || "",
      addressLine1: entry?.address_line1 || "",
      addressLine2: entry?.address_line2 || "",
      city: entry?.city || "",
      state: entry?.state || "",
      country: entry?.country_code || "",
      postalCode: entry?.postal_code || "",
      identifier: entry?.clt_id || "",
      loginUser: null,
      rosterEntry: entry,
      scheduledClasses: 0,
      accountRecords: Number(entry?.records) || 0,
      mappingNames: uniqueDirectoryNames([...(rosterTeacherStudents.get(rosterKey) || [])])
    });
  });

  const roleOrder = { student: 0, teacher: 1 };
  return rows.sort((left, right) => {
    const leftOrder = roleOrder[left.role] ?? 2;
    const rightOrder = roleOrder[right.role] ?? 2;
    if (leftOrder !== rightOrder) {
      return leftOrder - rightOrder;
    }
    return String(left.fullName || "").localeCompare(String(right.fullName || ""));
  });
}

function canEditAdminPerson(person) {
  if (!person || !["student", "teacher"].includes(person.role)) {
    return false;
  }
  if (person.loginUser?.id) {
    return true;
  }
  return Boolean(person.rosterEntry && person.identifier);
}

function compareAdminText(left, right) {
  return String(left || "").localeCompare(String(right || ""), undefined, { sensitivity: "base", numeric: true });
}

function toSnakeCase(value) {
  return String(value || "")
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[\s-]+/g, "_")
    .replace(/[^a-zA-Z0-9_]+/g, "")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

function compareAdminPeopleRows(left, right, sort) {
  const direction = sort?.direction === "desc" ? -1 : 1;
  const key = sort?.key || "role";
  let result = 0;
  if (key === "name") {
    result = compareAdminText(left.fullName, right.fullName);
  } else if (key === "role") {
    const order = { student: 0, teacher: 1 };
    result = (order[left.role] ?? 2) - (order[right.role] ?? 2);
  } else if (key === "identifier") {
    result = compareAdminText(left.identifier, right.identifier);
  } else if (key === "contact") {
    result = compareAdminText(
      [left.phone, left.email].filter(Boolean).join(" "),
      [right.phone, right.email].filter(Boolean).join(" ")
    );
  } else if (key === "scheduledClasses") {
    result = Number(left.scheduledClasses || 0) - Number(right.scheduledClasses || 0);
  } else if (key === "accountRecords") {
    result = Number(left.accountRecords || 0) - Number(right.accountRecords || 0);
  } else if (key === "mapping") {
    result = compareAdminText((left.mappingNames || []).join(", "), (right.mappingNames || []).join(", "));
  } else if (key === "status") {
    result = compareAdminText(left.status, right.status);
  }
  if (result === 0) {
    result = compareAdminText(left.fullName, right.fullName);
  }
  return result * direction;
}

function compareAdminClasses(left, right, sort, now, role) {
  const direction = sort?.direction === "desc" ? -1 : 1;
  const key = sort?.key || "starts_at";
  let result = 0;
  if (key === "class") {
    result = compareAdminText(
      left.subject || left.title || left.mode_label,
      right.subject || right.title || right.mode_label
    );
  } else if (key === "starts_at") {
    result = (new Date(left.starts_at).getTime() || 0) - (new Date(right.starts_at).getTime() || 0);
  } else if (key === "educator" || key === "students") {
    const leftParticipants = sessionParticipantNames(left);
    const rightParticipants = sessionParticipantNames(right);
    result = compareAdminText(
      key === "educator" ? leftParticipants.teachers : leftParticipants.students,
      key === "educator" ? rightParticipants.teachers : rightParticipants.students
    );
  } else if (key === "mode") {
    result = compareAdminText(
      `${left.mode_label || ""} ${left.platform || ""}`,
      `${right.mode_label || ""} ${right.platform || ""}`
    );
  } else if (key === "duration") {
    result = (Number(left.duration_min) || 0) - (Number(right.duration_min) || 0);
  } else if (key === "status") {
    const leftState = classJoinState(left, now, role);
    const rightState = classJoinState(right, now, role);
    result = compareAdminText(leftState.label, rightState.label);
  }
  if (result === 0) {
    result = compareAdminText(left.subject || left.title || "", right.subject || right.title || "");
    if (result === 0) {
      result = (new Date(left.starts_at).getTime() || 0) - (new Date(right.starts_at).getTime() || 0);
    }
  }
  return result * direction;
}

function compareAdminRosterMappings(left, right, sort) {
  const direction = sort?.direction === "desc" ? -1 : 1;
  const key = sort?.key || "student";
  let result = 0;
  if (key === "student") {
    result = compareAdminText(left.student_name, right.student_name);
  } else if (key === "student_id") {
    result = compareAdminText(left.student_id, right.student_id);
  } else if (key === "teacher") {
    result = compareAdminText(left.teacher_name, right.teacher_name);
  } else if (key === "clt_id") {
    result = compareAdminText(left.clt_id, right.clt_id);
  } else if (key === "records") {
    result = (Number(left.records) || 0) - (Number(right.records) || 0);
  }
  if (result === 0) {
    result = compareAdminText(left.student_name, right.student_name);
  }
  return result * direction;
}

function liveMappingClassCount(item, classes) {
  const studentIds = [item.student_id].map(Number);
  const teacherIds = [item.teacher_id].map(Number);
  return (classes || []).filter((session) => {
    const sessionStudents = [session.student_id, ...(session.student_ids || [])].map(Number).filter(Number.isFinite);
    const sessionTeachers = [session.teacher_id, session.host_id, ...(session.teacher_ids || [])].map(Number).filter(Number.isFinite);
    return studentIds.some((id) => sessionStudents.includes(id)) && teacherIds.some((id) => sessionTeachers.includes(id));
  }).length;
}

function compareAdminLiveMappings(left, right, sort, classes) {
  const direction = sort?.direction === "desc" ? -1 : 1;
  const key = sort?.key || "student";
  let result = 0;
  if (key === "student") {
    result = compareAdminText(left.student?.full_name, right.student?.full_name);
  } else if (key === "teacher") {
    result = compareAdminText(left.teacher?.full_name, right.teacher?.full_name);
  } else if (key === "classes") {
    result = liveMappingClassCount(left, classes) - liveMappingClassCount(right, classes);
  }
  if (result === 0) {
    result = compareAdminText(left.student?.full_name, right.student?.full_name);
  }
  return result * direction;
}

function AdminSortHeader({ label, column, sort, onSort, align = "left" }) {
  const active = sort?.key === column;
  return (
    <th
      className={align === "number" ? "admin-table-number" : undefined}
      aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        className={`admin-sort-btn${active ? " active" : ""}`}
        onClick={() => onSort(column)}
      >
        {label}
        <span className="admin-sort-arrow" aria-hidden="true">{active ? (sort.direction === "asc" ? "▲" : "▼") : "↕"}</span>
      </button>
    </th>
  );
}

function AdminActionIcon({ name }) {
  const common = {
    viewBox: "0 0 16 16",
    width: 14,
    height: 14,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true
  };
  if (name === "eye") {
    return (
      <svg {...common}>
        <path d="M1.6 8s2.3-4.1 6.4-4.1S14.4 8 14.4 8s-2.3 4.1-6.4 4.1S1.6 8 1.6 8Z" />
        <circle cx="8" cy="8" r="2" />
      </svg>
    );
  }
  if (name === "link") {
    return (
      <svg {...common}>
        <path d="M6.6 9.4l2.8-2.8" />
        <path d="M5.3 11.6l-.9.9a2.2 2.2 0 0 1-3.1-3.1l2-2a2.2 2.2 0 0 1 3.1 0" />
        <path d="M10.7 4.4l.9-.9a2.2 2.2 0 0 1 3.1 3.1l-2 2a2.2 2.2 0 0 1-3.1 0" />
      </svg>
    );
  }
  if (name === "trash") {
    return (
      <svg {...common}>
        <path d="M2.5 4.5h11" />
        <path d="M6.1 4.5V3h3.8v1.5" />
        <path d="M4.2 4.5l.6 8.3h6.4l.6-8.3" />
        <path d="M6.5 7v3.8" />
        <path d="M9.5 7v3.8" />
      </svg>
    );
  }
  if (name === "edit") {
    return (
      <svg {...common}>
        <path d="M10.8 2.3l2.9 2.9-7.6 7.6-3.5.6.6-3.5 7.6-7.6Z" />
        <path d="M9.2 3.9l2.9 2.9" />
      </svg>
    );
  }
  if (name === "offboard") {
    return (
      <svg {...common}>
        <circle cx="6" cy="5" r="2.2" />
        <path d="M1.9 13c.3-2.3 1.8-3.6 4.1-3.6 1.1 0 2 .25 2.7.75" />
        <path d="M10.6 9.3h4" />
      </svg>
    );
  }
  if (name === "restore") {
    return (
      <svg {...common}>
        <path d="M13.2 6.6A5.6 5.6 0 1 0 13.6 9" />
        <path d="M13.4 2.8v3.9h-3.9" />
      </svg>
    );
  }
  return null;
}

function AdminIconButton({ tone = "green", label, icon, onClick }) {
  return (
    <button
      type="button"
      className={`admin-icon-btn admin-icon-btn--${tone}`}
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        onClick?.(event);
      }}
    >
      <AdminActionIcon name={icon} />
    </button>
  );
}

const MEET_PRODUCT = "Junnu";
const ADMIN_TABLE_PAGE_SIZE = 20;
const ADMIN_PEOPLE_PAGE_SIZE = 10;
const ADMIN_PEOPLE_PAGE_SIZE_OPTIONS = [10, 20, 30, 50, 100];

function SessionJoinControls({ session, onJoin, joinLabel = "Join", role = "", now = Date.now() }) {
  const state = classJoinState(session, now, role);
  return (
    <span className="session-join-row">
      <span className={`session-state session-state--${state.key}`}>{state.key === "live" ? "Live" : state.label}</span>
      {state.canJoin ? (
        <button
          className="button portal-button green"
          type="button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onJoin(session);
          }}
        >
          {state.joinLabel || joinLabel}
        </button>
      ) : null}
      {String(role || "").toLowerCase() !== "student" ? (
        <button
          className="button portal-button blue"
          type="button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            downloadCalendarEvent(session);
          }}
        >
          Calendar
        </button>
      ) : null}
    </span>
  );
}

function junnuRoomId(session) {
  return String(session?.room_id || `${MEET_PRODUCT}-${session?.meeting_id || session?.id}`);
}

function downloadCalendarEvent(session) {
  const start = new Date(session.starts_at);
  const end = new Date(start.getTime() + Number(session.duration_min || 45) * 60000);
  const stamp = (date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const content = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    `UID:junnu-${session.meeting_id || session.id}@crablearn`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${String(session.title || session.subject || "Junnu class").replace(/[,;]/g, " ")}`,
    `DESCRIPTION:Join Junnu: ${session.join_url || ""}`,
    "END:VEVENT",
    "END:VCALENDAR"
  ].join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type: "text/calendar" }));
  link.download = "junnu-meeting.ics";
  link.click();
  URL.revokeObjectURL(link.href);
}

function toMeetingStartIso(localValue) {
  const raw = String(localValue || "").trim();
  if (!raw) {
    return null;
  }
  const withSeconds = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw) ? `${raw}:00` : raw;
  const date = new Date(withSeconds);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString();
}

function App() {
  const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || "";
  const junnuApiBaseUrl = import.meta.env.VITE_JUNNU_API_BASE_URL || apiBaseUrl;
  const initialPortalSession = readPortalSession();
  const [openNav, setOpenNav] = useState(null);
  const [signInMenuOpen, setSignInMenuOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState(defaultCategory);
  const [portalScreen, setPortalScreen] = useState(() => {
    const pathRole = getRoleFromPathname(window.location.pathname);
    const viewScreen = getPortalViewScreen(window.location.search);
    if (initialPortalSession?.user && ["student", "teacher"].includes(pathRole)) {
      if (viewScreen) {
        return viewScreen;
      }
      if (isPrivilegedAccount(initialPortalSession.user.role)) {
        return "admin-dashboard";
      }
    }
    return getPublicScreenFromPath(window.location.pathname);
  });
  const [signInRole, setSignInRole] = useState(() => {
    if (isEducatorAuthPath(window.location.pathname)) {
      return "teacher";
    }
    const routeRoleFromUrl = getRoleFromPathname(window.location.pathname);
    return routeRoleFromUrl && signInProfiles[routeRoleFromUrl] ? routeRoleFromUrl : "student";
  });
  const [routeRole, setRouteRole] = useState(() => getRoleFromPathname(window.location.pathname));
  const [loginIdentifier, setLoginIdentifier] = useState("");
  const signInMenuRef = useRef(null);
  const showPortalSection = Boolean(routeRole); // Determine if the portal section should be shown
  const [authMode, setAuthMode] = useState("login");
  const [loginMessage, setLoginMessage] = useState(() => {
    const role = getRoleFromPathname(window.location.pathname);
    if (role === "supervisor") {
      return "Use your supervisor ID or registered phone number with password to continue.";
    }
    if (role === "admin") {
      return "Use your admin ID or registered phone number with password to continue.";
    }
    if (role === "teacher") {
      return "Use your username or registered phone number with password to continue.";
    }
    return "Use your username or registered phone number with password to continue.";
  });
  const [callbackMessage, setCallbackMessage] = useState("Request a callback and we will match the learner with the right advisor.");
  const [taglineIndex, setTaglineIndex] = useState(0);
  const [homeSlide, setHomeSlide] = useState(0);
  const [homeSlidePaused, setHomeSlidePaused] = useState(false);
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [passwordRequestId, setPasswordRequestId] = useState("");
  const [passwordOtpResending, setPasswordOtpResending] = useState(false);
  const [loginTotpRequired, setLoginTotpRequired] = useState(false);
  const [googleAuthLoading, setGoogleAuthLoading] = useState(false);
  const [securityStatus, setSecurityStatus] = useState({ loading: false, error: "", email: "", totpEnabled: false, totpAvailable: true });
  const [totpSetup, setTotpSetup] = useState(null);
  const [totpSetupCode, setTotpSetupCode] = useState("");
  const [totpDisableCode, setTotpDisableCode] = useState("");
  const [securityMessage, setSecurityMessage] = useState("");
  const [securityBusy, setSecurityBusy] = useState(false);
  const whyViewportRef = useRef(null);
  const sessionPasswordRef = useRef(initialPortalSession?.password || "");
  const skipInitialClassRefreshRef = useRef(false);
  const [pushSessionToken, setPushSessionToken] = useState(initialPortalSession?.sessionToken || "");
  const [currentUser, setCurrentUser] = useState(initialPortalSession?.user || null);
  const [mappedRoster, setMappedRoster] = useState(initialPortalSession?.assignments || []);
  const [classPack, setClassPack] = useState(initialPortalSession?.classes || { month_label: "", eligible: 0, pending: 0, sessions: [] });
  const classHistory = classPack.history || [];
  const historyMonths = [...new Set(classHistory.map((session) => session.month_key).filter(Boolean))];
  const [historyMonth, setHistoryMonth] = useState("");
  const [activeMeeting, setActiveMeeting] = useState(null);
  const [instantAssignmentId, setInstantAssignmentId] = useState("");
  const [instantClassMessage, setInstantClassMessage] = useState("");
  const [studentLiveRooms, setStudentLiveRooms] = useState([]);
  const [pendingDirectRoom, setPendingDirectRoom] = useState(() => readPendingDirectRoom());
  const [meetingKind, setMeetingKind] = useState("o2o");
  const [meetingTitle, setMeetingTitle] = useState("");
  const [meetingStart, setMeetingStart] = useState("");
  const [meetingDuration, setMeetingDuration] = useState("45");
  const [meetingRecurrence, setMeetingRecurrence] = useState("none");
  const [meetingOccurrences, setMeetingOccurrences] = useState("4");
  const [meetingStudentId, setMeetingStudentId] = useState("");
  const [meetingTeacherId, setMeetingTeacherId] = useState("");
  const [meetingStudentIds, setMeetingStudentIds] = useState([]);
  const [meetingTeacherIds, setMeetingTeacherIds] = useState([]);
  const [meetingMessage, setMeetingMessage] = useState("Pick o2o or o2m, then save the call.");
  const [mapStudentId, setMapStudentId] = useState("");
  const [mapTeacherId, setMapTeacherId] = useState("");
  const [mapNewPassword, setMapNewPassword] = useState("");
  const [rosterSyncPassword, setRosterSyncPassword] = useState("");
  const [rosterSyncMessage, setRosterSyncMessage] = useState("");
  const [adminRosterSyncing, setAdminRosterSyncing] = useState(false);
  const [assignmentMessage, setAssignmentMessage] = useState("Load users, then map a student with an educator.");
  const [authMessage, setAuthMessage] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [adminPassword, setAdminPassword] = useState(() => (
    isPrivilegedAccount(initialPortalSession?.user?.role) ? String(initialPortalSession?.password || "") : ""
  ));
  const [adminActionMessage, setAdminActionMessage] = useState("Admin actions require password verification.");
  const [adminUsersLoading, setAdminUsersLoading] = useState(false);
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminClasses, setAdminClasses] = useState([]);
  const [adminLiveRooms, setAdminLiveRooms] = useState([]);
  const [adminLiveRoomsBusy, setAdminLiveRoomsBusy] = useState(false);
  const [adminLiveRoomsError, setAdminLiveRoomsError] = useState("");
  const [adminRoster, setAdminRoster] = useState({ students: [], teachers: [], mappings: [] });
  const [adminPeopleFilter, setAdminPeopleFilter] = useState("all");
  const [adminPeopleStatusFilter, setAdminPeopleStatusFilter] = useState("all");
  const [adminPeopleSearch, setAdminPeopleSearch] = useState("");
  const [adminPeoplePage, setAdminPeoplePage] = useState(1);
  const [adminPeoplePageSize, setAdminPeoplePageSize] = useState(() => {
    try {
      const saved = window.localStorage.getItem("crablearn-admin-people-page-size-v2");
      if (saved === "all" || saved === "auto") {
        return saved;
      }
      const numeric = Number(saved);
      return ADMIN_PEOPLE_PAGE_SIZE_OPTIONS.includes(numeric) ? numeric : "auto";
    } catch (error) {
      return "auto";
    }
  });
  const [adminAutoPeopleRows, setAdminAutoPeopleRows] = useState(ADMIN_PEOPLE_PAGE_SIZE);
  const adminPeopleTableWrapRef = useRef(null);
  const [adminPeopleSort, setAdminPeopleSort] = useState({ key: "role", direction: "asc" });
  const [editingAccount, setEditingAccount] = useState(null);
  const [addAccountRole, setAddAccountRole] = useState(null);
  const [offboardingPerson, setOffboardingPerson] = useState(null);
  const [offboardBusy, setOffboardBusy] = useState(false);
  const [offboardError, setOffboardError] = useState("");
  const [adminPeopleNotice, setAdminPeopleNotice] = useState("");
  const [adminClassFilter, setAdminClassFilter] = useState("all");
  const [adminClassSearch, setAdminClassSearch] = useState("");
  const [adminClassPage, setAdminClassPage] = useState(1);
  const [adminClassSort, setAdminClassSort] = useState({ key: "starts_at", direction: "desc" });
  const [adminWorkspaceTab, setAdminWorkspaceTab] = useState(() => getAdminTabFromSearch(window.location.search));
  const [adminAccountsRefreshKey, setAdminAccountsRefreshKey] = useState(0);
  const [expandedAdminPersonKey, setExpandedAdminPersonKey] = useState("");
  const [expandedAdminClassKey, setExpandedAdminClassKey] = useState("");
  const [adminLiveMappingSort, setAdminLiveMappingSort] = useState({ key: "student", direction: "asc" });
  const [adminRosterMappingSearch, setAdminRosterMappingSearch] = useState("");
  const [adminRosterMappingPage, setAdminRosterMappingPage] = useState(1);
  const [adminRosterMappingSort, setAdminRosterMappingSort] = useState({ key: "student", direction: "asc" });
  const [passwordChangeRequests, setPasswordChangeRequests] = useState([]);
  const [auditFilter, setAuditFilter] = useState("all");
  const [approvalContacts, setApprovalContacts] = useState({
    admin: {
      phone: "+919787001217",
      email: "padmaja.vamsee@gmail.com"
    },
    supervisor: {
      phone: "+919873762244",
      email: "vrvamsee@gmail.com"
    }
  });
  const [rowResetPasswords, setRowResetPasswords] = useState({});
  const [rowActionStatus, setRowActionStatus] = useState({});
  const directoryStudents = adminUsers.filter((user) => String(user.role || "").toLowerCase() === "student" && String(user.status || "").toLowerCase() === "approved");
  const directoryTeachers = adminUsers.filter((user) => String(user.role || "").toLowerCase() === "teacher" && String(user.status || "").toLowerCase() === "approved");
  const pendingEducators = adminUsers.filter((user) => String(user.role || "").toLowerCase() === "teacher" && String(user.status || "").toLowerCase() === "pending");
  const pendingStudents = adminUsers.filter((user) => String(user.role || "").toLowerCase() === "student" && String(user.status || "").toLowerCase() === "pending");
  const pendingPasswordRequests = passwordChangeRequests.filter((request) => String(request.status || "").toLowerCase() === "pending");
  const educatorStudents = mappedRoster
    .map((item) => item.student)
    .filter((person) => person && !isAccountsSummaryName(person.full_name))
    .filter((person, index, list) => person && list.findIndex((row) => Number(row.id) === Number(person.id)) === index);
  const learnerTeachers = mappedRoster
    .map((item) => item.teacher)
    .filter((person, index, list) => person && list.findIndex((row) => Number(row.id) === Number(person.id)) === index);
  const studentMappings = new Map();
  const teacherMappings = new Map();
  mappedRoster.forEach((item) => {
    if (item.student && item.teacher) {
      studentMappings.set(Number(item.student_id), [...(studentMappings.get(Number(item.student_id)) || []), item.teacher]);
      teacherMappings.set(Number(item.teacher_id), [...(teacherMappings.get(Number(item.teacher_id)) || []), item.student]);
    }
  });

  const activeSubjects = useMemo(
    () => subjectGroups.find((group) => group.name === activeCategory)?.subjects ?? [],
    [activeCategory]
  );

  const activePortalRole = routeRole || signInRole || "student";
  const activeSignInProfile = signInProfiles[activePortalRole] || signInProfiles.student;
  const currentUserRole = String(currentUser?.role || "").toLowerCase();
  const [nowTick, setNowTick] = useState(() => Date.now());
  const isAdmin = isPrivilegedAccount(currentUserRole);
  const canScheduleClasses = currentUserRole === "teacher" || isAdmin;
  const canStartInstantClass = ["teacher", "admin", "supervisor"].includes(currentUserRole);
  const isStudentViewer = currentUserRole === "student";
  const rawLearnerName = currentUser?.full_name || currentUser?.name || "Learner";
  const learnerName = currentUserRole === "supervisor" && /^supervisor(?:\s*\d+)?$/i.test(String(rawLearnerName).trim()) ? "Supervisor" : rawLearnerName;
  const currentLoginIdentifier = currentUser?.phone || currentUser?.loginId || currentUser?.full_name || "";
  const roleLabel = formatPortalRoleLabel(currentUserRole || activePortalRole);
  const learnerInitials = String(learnerName || roleLabel || "U").trim().split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "U";
  const usesLargeJunnuRoom = activeMeeting
    ? normalizeMeetingKind(activeMeeting.kind) === "o2m" || (Array.isArray(activeMeeting.participant_ids) && activeMeeting.participant_ids.length > 2)
    : false;
  const junnuRoomProps = activeMeeting ? {
    apiBaseUrl: junnuApiBaseUrl,
    roomId: junnuRoomId(activeMeeting),
    displayName: learnerName,
    identifier: currentLoginIdentifier,
    password: sessionPasswordRef.current || "",
    title: meetingDisplayTitle(activeMeeting),
    waitingFor: normalizeMeetingKind(activeMeeting.kind) === "o2m" ? "other participants" : sessionPeopleLabel(activeMeeting),
    invite: directInviteFor(activeMeeting),
    participantCount: sessionParticipantCount(activeMeeting),
    userRole: currentUser?.role,
    onLeave: leaveMeeting
  } : null;
  const instantClassOptions = useMemo(() => {
    if (!currentUser) {
      return [];
    }
    const role = String(currentUser.role || "").trim().toLowerCase();
    if (!["teacher", "admin", "supervisor"].includes(role)) {
      return [];
    }
    const isPrivilegedHost = role === "admin" || role === "supervisor";
    return (mappedRoster || [])
      .filter((assignment) => assignment?.student && assignment?.teacher)
      .filter((assignment) => {
        if (isPrivilegedHost) {
          return !isAccountsSummaryName(assignment.student?.full_name) && !isAccountsSummaryName(assignment.teacher?.full_name);
        }
        return !isAccountsSummaryName((role === "student" ? assignment.teacher : assignment.student)?.full_name);
      })
      .map((assignment) => ({
        assignment,
        counterpart: isPrivilegedHost
          ? {
            full_name: `${assignment.teacher.full_name || "Educator"} ↔ ${assignment.student.full_name || "Student"}`,
            phone: "",
            role: "pair"
          }
          : role === "student" ? assignment.teacher : assignment.student
      }));
  }, [currentUser, mappedRoster]);
  const isPrivilegedInstantHost = ["admin", "supervisor"].includes(currentUserRole);
  const instantCounterpartLabel = currentUserRole === "student" ? "educator" : isPrivilegedInstantHost ? "student pair" : "student";
  const adminPeopleRows = useMemo(() => buildAdminPeopleRows({
    users: adminUsers,
    roster: adminRoster,
    classes: adminClasses,
    assignments: mappedRoster
  }), [adminUsers, adminRoster, adminClasses, mappedRoster]);
  const adminStudentRows = adminPeopleRows.filter((person) => person.role === "student");
  const adminEducatorRows = adminPeopleRows.filter((person) => person.role === "teacher");
  const adminStaffRows = adminPeopleRows.filter((person) => !["student", "teacher"].includes(person.role));
  const mappingChoiceForPerson = (person) => {
    if (person.loginUser) {
      return {
        value: `${person.loginUser.accountSource || "local"}:${person.loginUser.id}`,
        label: `${person.fullName} (${person.phone || person.email || "login account"})`
      };
    }
    if (person.identifier) {
      return {
        value: `roster:${person.identifier}`,
        label: `${person.fullName} · ${person.identifier} (roster — create login)`
      };
    }
    return null;
  };
  const mappingStudentChoices = adminStudentRows.map(mappingChoiceForPerson).filter(Boolean);
  const mappingTeacherChoices = adminEducatorRows.map(mappingChoiceForPerson).filter(Boolean);
  const mappingNeedsPassword = String(mapStudentId || "").startsWith("roster:") || String(mapTeacherId || "").startsWith("roster:");
  const adminLoginOnlyStudentCount = adminStudentRows.filter((person) => !person.rosterEntry).length;
  const adminLoginOnlyEducatorCount = adminEducatorRows.filter((person) => !person.rosterEntry).length;
  const adminPendingTotal = pendingStudents.length + pendingEducators.length;
  const adminRequestTotal = adminPendingTotal + pendingPasswordRequests.length;
  const adminPeopleQuery = adminPeopleSearch.trim().toLowerCase();
  const adminFilteredPeople = adminPeopleRows
    .filter((person) => {
      if (adminPeopleFilter === "students" && person.role !== "student") {
        return false;
      }
      if (adminPeopleFilter === "educators" && person.role !== "teacher") {
        return false;
      }
      if (adminPeopleFilter === "pending" && person.status !== "pending") {
        return false;
      }
      if (adminPeopleFilter === "staff" && ["student", "teacher"].includes(person.role)) {
        return false;
      }
      if (adminPeopleStatusFilter !== "all" && person.status !== adminPeopleStatusFilter) {
        return false;
      }
      if (!adminPeopleQuery) {
        return true;
      }
      return [person.fullName, person.phone, person.email, person.role, person.status, person.identifier]
        .some((value) => String(value || "").toLowerCase().includes(adminPeopleQuery));
    });
  const adminSortedPeople = adminFilteredPeople
    .slice()
    .sort((left, right) => compareAdminPeopleRows(left, right, adminPeopleSort));
  const adminPeoplePageSizeValue = adminPeoplePageSize === "auto"
    ? Math.max(1, adminAutoPeopleRows)
    : adminPeoplePageSize === "all"
      ? Math.max(1, adminSortedPeople.length)
      : adminPeoplePageSize;
  const adminPeoplePageCount = Math.max(1, Math.ceil(adminSortedPeople.length / adminPeoplePageSizeValue));
  const adminPeoplePageSafe = Math.min(Math.max(adminPeoplePage, 1), adminPeoplePageCount);
  const adminPeoplePageWindow = Math.min(5, adminPeoplePageCount);
  const adminPeoplePageStart = Math.max(1, Math.min(adminPeoplePageSafe - 2, adminPeoplePageCount - adminPeoplePageWindow + 1));
  const adminPeoplePageNumbers = Array.from({ length: adminPeoplePageWindow }, (_, index) => adminPeoplePageStart + index);
  const adminVisiblePeople = adminSortedPeople.slice(
    (adminPeoplePageSafe - 1) * adminPeoplePageSizeValue,
    adminPeoplePageSafe * adminPeoplePageSizeValue
  );
  const adminUpcomingClasses = adminClasses.filter((session) => (
    !["cancelled", "ended", "expired"].includes(classJoinState(session, nowTick, currentUserRole).key)
  ));
  const adminClassQuery = adminClassSearch.trim().toLowerCase();
  const adminFilteredClasses = (adminClassFilter === "upcoming" ? adminUpcomingClasses : adminClasses)
    .filter((session) => {
      if (!adminClassQuery) {
        return true;
      }
      const participants = sessionParticipantNames(session);
      return [session.subject, session.title, session.mode_label, session.platform, session.status, participants.teachers, participants.students]
        .some((value) => String(value || "").toLowerCase().includes(adminClassQuery));
    });
  const adminSortedClasses = adminFilteredClasses
    .slice()
    .sort((left, right) => compareAdminClasses(left, right, adminClassSort, nowTick, currentUserRole));
  const adminClassPageCount = Math.max(1, Math.ceil(adminSortedClasses.length / ADMIN_TABLE_PAGE_SIZE));
  const adminClassPageSafe = Math.min(Math.max(adminClassPage, 1), adminClassPageCount);
  const adminVisibleClasses = adminSortedClasses.slice(
    (adminClassPageSafe - 1) * ADMIN_TABLE_PAGE_SIZE,
    adminClassPageSafe * ADMIN_TABLE_PAGE_SIZE
  );
  const adminRosterMappingQuery = adminRosterMappingSearch.trim().toLowerCase();
  const adminLiveMappings = mappedRoster
    .slice()
    .sort((left, right) => compareAdminLiveMappings(left, right, adminLiveMappingSort, adminClasses));
  const adminFilteredLiveMappings = adminLiveMappings.filter((mapping) => {
    if (!adminRosterMappingQuery) {
      return true;
    }
    return [
      mapping.student?.full_name,
      mapping.student?.phone,
      mapping.student?.email,
      mapping.student_id,
      mapping.teacher?.full_name,
      mapping.teacher?.phone,
      mapping.teacher?.email,
      mapping.teacher_id,
      mapping.mapped_by
    ].some((value) => String(value || "").toLowerCase().includes(adminRosterMappingQuery));
  });
  const adminFilteredRosterMappings = adminRoster.mappings.filter((mapping) => {
    if (!adminRosterMappingQuery) {
      return true;
    }
    return [mapping.student_name, mapping.student_id, mapping.teacher_name, mapping.clt_id]
      .some((value) => String(value || "").toLowerCase().includes(adminRosterMappingQuery));
  });
  const adminSortedRosterMappings = adminFilteredRosterMappings
    .slice()
    .sort((left, right) => compareAdminRosterMappings(left, right, adminRosterMappingSort));
  const adminRosterMappingPageCount = Math.max(1, Math.ceil(adminSortedRosterMappings.length / ADMIN_TABLE_PAGE_SIZE));
  const adminRosterMappingPageSafe = Math.min(Math.max(adminRosterMappingPage, 1), adminRosterMappingPageCount);
  const adminVisibleRosterMappings = adminSortedRosterMappings.slice(
    (adminRosterMappingPageSafe - 1) * ADMIN_TABLE_PAGE_SIZE,
    adminRosterMappingPageSafe * ADMIN_TABLE_PAGE_SIZE
  );
  const adminNavItems = [
    {
      id: "people",
      group: "Workspace",
      label: "User Management",
      Icon: Users,
      description: "Manage students, educators, staff, and their accounts.",
      count: adminPeopleRows.length
    },
    {
      id: "classes",
      group: "Workspace",
      label: "Classes",
      Icon: CalendarDays,
      description: "Every scheduled 1-to-1 and group class across the team.",
      count: adminClasses.length
    },
    {
      id: "mappings",
      group: "Workspace",
      label: "Mappings",
      Icon: GitBranch,
      description: "Live-class assignments and read-only Accounts roster pairings.",
      count: mappedRoster.length + adminRoster.mappings.length
    },
    {
      id: "requests",
      group: "Review & delivery",
      label: "Requests",
      Icon: Inbox,
      description: "Review new student, educator, and password requests in one place.",
      count: adminRequestTotal
    },
    {
      id: "approvals",
      group: "Review & delivery",
      label: "Approvals",
      Icon: ShieldCheck,
      description: "Review new account requests before access is granted.",
      count: adminPendingTotal
    },
    {
      id: "push",
      group: "Review & delivery",
      label: "Push",
      Icon: BellRing,
      description: "Review AI-drafted notifications and configure automated push policies.",
      count: 0
    },
    {
      id: "accounts",
      group: "Finance & tools",
      label: "Accounts",
      Icon: Wallet,
      description: "Finance records, analytics, reports, enrollment, and rate cards in one workspace.",
      count: null
    },
    {
      id: "tools",
      group: "Finance & tools",
      label: "Tools",
      Icon: Wrench,
      description: "Admin verification, scheduling, and account management.",
      count: 0
    }
  ];
  const activeAdminNav = adminNavItems.find((item) => item.id === adminWorkspaceTab) || adminNavItems[0];
  const isAccountsPortal = activePortalRole === "accounts";
  const googleSignInAvailable = useMemo(() => isGoogleSignInConfigured(), []);
  const canAccessAccountsPage = canViewAccounts(currentUserRole);
  const accountsAccessDenied = Boolean(currentUser) && isAccountsPortal && !canAccessAccountsPage;
  const showAccountsDashboard = isAccountsPortal && canAccessAccountsPage && portalScreen === "accounts-dashboard";
  const showMarketingContent = portalScreen === "home" && !showPortalSection;
  const showEducatorJoin = portalScreen === "become-educator" && !showPortalSection;
  const showStudentJoin = portalScreen === "join-student" && !showPortalSection;
  const showQuizPage = portalScreen === "practice-quiz" && !showPortalSection;
  const showBookEducator = portalScreen === "book-educator" && !showPortalSection;
  const showEducatorAuth = portalScreen === "educator-login" && !showPortalSection;
  const showPublicPage = showMarketingContent || showEducatorJoin || showEducatorAuth || showStudentJoin || showQuizPage || showBookEducator;
  const showPortalPreviewSection = showPortalSection && !showAccountsDashboard;
  const showStudentPortalTabs = Boolean(currentUser) && ["student", "teacher"].includes(activePortalRole) && (currentUserRole === activePortalRole || isAdmin);
  const showPrivilegedWorkspaceTabs = Boolean(currentUser) && isAdmin;
  const isPrivilegedPortalRole = ["admin", "supervisor"].includes(activePortalRole);
  const isPortalLoginView = portalScreen === "login" && ["student", "teacher", "admin", "supervisor"].includes(activePortalRole);
  const isPrivilegedLoginView = portalScreen === "login" && isPrivilegedPortalRole;
  const isPrivilegedWorkspaceUser = ["admin", "supervisor"].includes(String(currentUser?.role || "").toLowerCase());
  const showWorkspaceV2 = Boolean(currentUser) && ["student", "teacher", "admin", "supervisor"].includes(String(currentUser.role || "").toLowerCase()) && ["student", "teacher"].includes(activePortalRole) && ["dashboard", "live", "schedule", "history", "security"].includes(portalScreen) && !(String(currentUser.role || "").toLowerCase() === "student" && portalScreen === "schedule");
  const showStudentSupportContent = !showAccountsDashboard && !isAdmin && portalScreen === "login" && !isPortalLoginView;
  const isStudentLoginView = activePortalRole === "student" && portalScreen === "login";
  const isStudentWorkspaceView = ["student", "teacher"].includes(activePortalRole) && ["dashboard", "live", "schedule", "history", "security"].includes(portalScreen);
  const isEducatorWorkspace = Boolean(currentUser) && activePortalRole === "teacher" && isStudentWorkspaceView;
  const isSignedInWorkspace = Boolean(currentUser) && isStudentWorkspaceView;
  const privilegedPortalLabel = currentUserRole === "supervisor" || activePortalRole === "supervisor" ? "Supervisor" : "Admin";
  const portalPreviewLabel = portalScreen === "admin-dashboard"
    ? `${privilegedPortalLabel} workspace`
    : isAccountsPortal
      ? "Accounts workspace"
      : `${formatPortalRoleLabel(activePortalRole)} portal`;
  const portalLoginLabel = isAccountsPortal ? "accounts / admin" : activeSignInProfile.badgeText;
  const showGlobalHomeButton = showPortalSection || portalScreen !== "home";

  const portalScreenTitle = (() => {
    if (portalScreen === "login") {
      return isAccountsPortal ? "Accounts" : `${formatPortalRoleLabel(activePortalRole)} portal`;
    }
    if (portalScreen === "accounts-dashboard") {
      return "Accounts dashboard";
    }
    if (portalScreen === "admin-dashboard") {
      return `${privilegedPortalLabel} dashboard`;
    }
    if (portalScreen === "requests") {
      return "New requests";
    }
    if (portalScreen === "meet") {
      return "Live call";
    }
    if (portalScreen === "live") {
      return "Join class";
    }
    if (portalScreen === "schedule") {
      return "Schedule class";
    }
    if (portalScreen === "history") {
      return "Scheduled history";
    }
    if (portalScreen === "security") {
      return "Account security";
    }
    if (portalScreen === "dashboard") {
      return "Classes";
    }
    return "Portal";
  })();

  const activeAuthRole = useMemo(() => {
    if (signInRole === "accounts") {
      return "accounts";
    }
    if (["admin", "supervisor"].includes(signInRole)) {
      return signInRole;
    }

    const sanitizedPhone = String(loginIdentifier || "").replace(/\D/g, "");
    return teacherPhoneRoleOverrides[sanitizedPhone] || signInRole;
  }, [loginIdentifier, signInRole]);
  // Signup must always follow the portal the user opened (Student portal or
  // Teacher portal). A saved/prefilled phone number must never switch the
  // registration form into the other role.
  const registrationRole = activePortalRole === "teacher" ? "teacher" : "student";

  useEffect(() => {
    if (!currentUser || (!sessionPasswordRef.current && !pushSessionToken)) {
      return;
    }
    window.sessionStorage.setItem(PORTAL_SESSION_KEY, JSON.stringify({
      user: currentUser,
      password: sessionPasswordRef.current,
      sessionToken: pushSessionToken,
      assignments: mappedRoster,
      classes: classPack
    }));
  }, [currentUser, mappedRoster, classPack, pushSessionToken]);

  useEffect(() => {
    const handlePopState = () => {
      setActiveMeeting(null);
      const path = window.location.pathname;
      const publicScreen = getPublicScreenFromPath(path);
      const role = getRoleFromPathname(path);
      if (role) {
        setRouteRole(role);
        if (isEducatorAuthPath(path)) {
          setSignInRole("teacher");
          setLoginIdentifier("");
        } else if (isStudentJoinPath(path)) {
          setSignInRole("student");
          setLoginIdentifier("");
        }
        if (!currentUser) {
          setPortalScreen("login");
          return;
        }
        const viewScreen = getPortalViewScreen(window.location.search);
        if (viewScreen) {
          setPortalScreen(viewScreen);
          return;
        }
        if (isPrivilegedAccount(currentUser.role)) {
          setAdminWorkspaceTab(getAdminTabFromSearch(window.location.search));
          setPortalScreen("admin-dashboard");
          return;
        }
        setPortalScreen("dashboard");
        return;
      }
      setRouteRole(null);
      setPortalScreen(publicScreen);
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [currentUser]);

  useEffect(() => {
    if (!routeRole) {
      return;
    }
    if (["admin", "supervisor"].includes(routeRole)) {
      setSignInRole(routeRole);
      if (!currentUser) {
        setPortalScreen("login");
        return;
      }
      if (isPrivilegedAccount(currentUser.role)) {
        setPortalScreen((current) => (current === "requests" ? current : "admin-dashboard"));
        return;
      }
    }
    if (signInProfiles[routeRole]) {
      setSignInRole(routeRole);
    }
    if (!currentUser) {
      setPortalScreen("login");
      return;
    }
    setPortalScreen((current) => {
      if (["meet", "dashboard", "live", "schedule", "history", "security", "requests", "admin-dashboard", "accounts-dashboard"].includes(current)) {
        return current;
      }
      if (routeRole === "accounts") {
        return "accounts-dashboard";
      }
      return isPrivilegedAccount(currentUser?.role) ? "admin-dashboard" : "dashboard";
    });
  }, [routeRole, currentUser]);

  useEffect(() => {
    if (!currentUser || !["student", "teacher"].includes(String(currentUser.role || "").toLowerCase())) {
      return;
    }
    if (!PORTAL_WORKSPACE_SCREENS.includes(portalScreen)) {
      return;
    }
    const role = ["student", "teacher"].includes(routeRole) ? routeRole : String(currentUser.role).toLowerCase();
    try {
      window.sessionStorage.setItem(lastPortalViewKey(role, currentUser.id), portalScreen);
    } catch (_error) {
      // Remembering the last view is a convenience; navigation still works without storage.
    }
  }, [portalScreen, routeRole, currentUser]);

  useEffect(() => {
    if (!currentUser || !isAdmin || portalScreen !== "admin-dashboard") {
      return;
    }
    const role = getPrivilegedPortalRole(currentUser.role);
    try {
      window.sessionStorage.setItem(lastAdminViewKey(currentUser.id), JSON.stringify({ tab: adminWorkspaceTab, role }));
    } catch (_error) {
      // Remembering the last admin tab is a convenience; URL/history navigation still works without storage.
    }
    const target = getAdminTabUrl(adminWorkspaceTab, role);
    if (`${window.location.pathname}${window.location.search}` !== target) {
      window.history.replaceState({}, "", target);
    }
    if (routeRole !== role) {
      setRouteRole(role);
    }
  }, [adminWorkspaceTab, currentUser, isAdmin, portalScreen, routeRole]);

  useEffect(() => {
    const path = window.location.pathname;
    if (isEducatorAuthPath(path)) {
      window.history.replaceState({}, "", "/Teacher%20portal");
    } else if (isStudentJoinPath(path)) {
      window.history.replaceState({}, "", "/Student%20portal");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!googleSignInAvailable) {
      return undefined;
    }
    readGoogleRedirectCredential()
      .then((result) => {
        if (!cancelled && result?.credential) {
          applyGoogleSession(result.credential);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          const message = googleAuthErrorMessage(error);
          setLoginMessage(message);
          setAuthMessage(message);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (portalScreen !== "security" || !currentUser || !["student", "teacher"].includes(String(currentUser.role || "").toLowerCase())) {
      return;
    }
    setTotpSetup(null);
    setTotpSetupCode("");
    setTotpDisableCode("");
    setSecurityMessage("");
    loadSecurityStatus();
  }, [portalScreen, currentUser?.id, currentUser?.role, pushSessionToken]);

  useEffect(() => {
    if (!currentUser || !isAdmin) {
      return;
    }
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get("open") === "push-approvals") {
        setAdminWorkspaceTab("push");
        setPortalScreen("admin-dashboard");
        url.searchParams.delete("open");
        url.searchParams.set("tab", "push");
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
      }
    } catch (_error) {
      // Notification deep links are best effort.
    }
  }, [currentUser, isAdmin]);

  useEffect(() => {
    const interval = setInterval(() => {
      setTaglineIndex((prev) => (prev + 1) % taglines.length);
    }, 4000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!showMarketingContent || homeSlidePaused) {
      return undefined;
    }
    const interval = setInterval(() => {
      goToHeroPage(homeSlide + 1);
    }, 5500);
    return () => clearInterval(interval);
  }, [showMarketingContent, homeSlidePaused, homeSlide]);

  useEffect(() => {
    if (!signInMenuOpen) {
      return undefined;
    }
    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setSignInMenuOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [signInMenuOpen]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (historyMonths.length && !historyMonths.includes(historyMonth)) {
      setHistoryMonth(historyMonths[0]);
    }
  }, [historyMonth, historyMonths.join(",")]);

  useEffect(() => {
    if (!instantClassOptions.length) {
      if (instantAssignmentId) {
        setInstantAssignmentId("");
      }
      return;
    }
    if (!instantClassOptions.some(({ assignment }) => String(assignment.id) === String(instantAssignmentId))) {
      setInstantAssignmentId(String(instantClassOptions[0].assignment.id));
    }
  }, [instantAssignmentId, instantClassOptions]);

  useEffect(() => {
    if (!pendingDirectRoom || !currentUser) {
      return;
    }
    const match = /^Direct-(\d+)$/i.exec(String(pendingDirectRoom));
    if (!match) {
      setPendingDirectRoom("");
      return;
    }
    const assignment = (mappedRoster || []).find((item) => Number(item.id) === Number(match[1]));
    if (!assignment) {
      return;
    }
    setPendingDirectRoom("");
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has("room")) {
        url.searchParams.delete("room");
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
      }
    } catch (_error) {
      // The room still opens even if the URL cannot be cleaned up.
    }
    openDirectRoom(assignment);
  }, [pendingDirectRoom, currentUser, mappedRoster]);

  useEffect(() => {
    if (portalScreen !== "meet" || !activeMeeting) {
      return;
    }
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    document.querySelector(".meet-room")?.scrollIntoView({ block: "start" });
  }, [portalScreen, activeMeeting]);

  function goToHeroPage(index) {
    const next = ((index % heroPages.length) + heroPages.length) % heroPages.length;
    setHomeSlide(next);
  }

  function handleHomeHashNav(event, id) {
    if (id === "become-educator") {
      event.preventDefault();
      goToEducatorJoin();
      return;
    }
    if (id === "practice-quiz") {
      event.preventDefault();
      goToQuizPage();
      return;
    }
    if (id === "book-educator" || id === "contact") {
      event.preventDefault();
      if (showMarketingContent && id === "contact") {
        setOpenNav(null);
        document.getElementById("contact")?.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      goToBookEducator();
      return;
    }
    if (!showMarketingContent) {
      return;
    }
    event.preventDefault();
    setOpenNav(null);
    if (id === "top") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function loadMyClasses(identifier, password, sessionToken = pushSessionToken) {
    try {
      const response = await fetch(`${apiBaseUrl}/api/classes/mine`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {})
        },
        body: JSON.stringify({ identifier, password })
      });
      const payload = await response.json();
      if (payload?.ok && payload.classes) {
        setClassPack(payload.classes);
      }
      if (payload?.ok && Array.isArray(payload.assignments)) {
        setMappedRoster(payload.assignments);
      }
    } catch (_error) {
      // Keep the class list from login when the refresh call is unavailable.
    }
  }

  async function loadStudentLiveRooms(identifier = currentLoginIdentifier, password = sessionPasswordRef.current, sessionToken = pushSessionToken) {
    if (!currentUser || String(currentUser.role || "").toLowerCase() !== "student") {
      return;
    }
    try {
      const response = await fetch(`${apiBaseUrl}/api/classes/live-rooms`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {})
        },
        body: JSON.stringify({ identifier, password })
      });
      const payload = await response.json();
      if (payload?.ok && Array.isArray(payload.rooms)) {
        setStudentLiveRooms(payload.rooms);
      }
    } catch (_error) {
      // Keep the last known live rooms if the refresh call is unavailable.
    }
  }

  useEffect(() => {
    if (!currentUser || !["student", "teacher"].includes(currentUserRole)) {
      return;
    }
    if (!["dashboard", "live", "schedule"].includes(portalScreen)) {
      return;
    }
    if (!sessionPasswordRef.current && !pushSessionToken) {
      return;
    }
    if (skipInitialClassRefreshRef.current) {
      skipInitialClassRefreshRef.current = false;
      return;
    }
    loadMyClasses(currentLoginIdentifier, sessionPasswordRef.current, pushSessionToken);
    if (currentUserRole === "student") {
      loadStudentLiveRooms(currentLoginIdentifier, sessionPasswordRef.current, pushSessionToken);
    }
  }, [portalScreen, currentUser?.id]);

  useEffect(() => {
    if (!currentUser || currentUserRole !== "student") {
      setStudentLiveRooms([]);
      return undefined;
    }
    if (!["dashboard", "live"].includes(portalScreen)) {
      return undefined;
    }
    if (!sessionPasswordRef.current && !pushSessionToken) {
      return undefined;
    }
    loadMyClasses(currentLoginIdentifier, sessionPasswordRef.current, pushSessionToken);
    loadStudentLiveRooms(currentLoginIdentifier, sessionPasswordRef.current, pushSessionToken);
    const timer = window.setInterval(() => {
      loadMyClasses(currentLoginIdentifier, sessionPasswordRef.current, pushSessionToken);
      loadStudentLiveRooms(currentLoginIdentifier, sessionPasswordRef.current, pushSessionToken);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [portalScreen, currentUser?.id, currentUserRole, pushSessionToken]);

  useEffect(() => {
    if (currentUserRole === "student" && portalScreen === "schedule") {
      navigatePortalView("live", { replace: true });
    }
  }, [currentUserRole, portalScreen]);

  function pushRoomHistoryEntry() {
    try {
      window.history.pushState({ ...(window.history.state || {}), inRoom: true }, "", `${window.location.pathname}${window.location.search}`);
    } catch (_error) {
      // History state is best-effort; the room still opens without it.
    }
  }

  function openDirectRoom(assignment) {
    if (!assignment || !assignment.id) {
      return;
    }
    const now = new Date().toISOString();
    setActiveMeeting({
      id: assignment.id,
      room_id: `Direct-${assignment.id}`,
      kind: "o2o",
      subject: "Instant live class",
      platform: MEET_PRODUCT,
      starts_at: now,
      duration_min: 60,
      status: "live",
      started_at: now,
      student_id: assignment.student_id,
      teacher_id: assignment.teacher_id,
      student: assignment.student,
      teacher: assignment.teacher,
      mode_label: "o2o",
      month_key: now.slice(0, 7)
    });
    pushRoomHistoryEntry();
    setPortalScreen("meet");
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }

  function handleStartInstantClass() {
    if (String(currentUser?.role || "").toLowerCase() === "student") {
      setInstantClassMessage("Wait for your educator to start an instant live class, then join it from Classroom.");
      return;
    }
    if (!instantClassOptions.length) {
      setInstantClassMessage(
        isPrivilegedInstantHost
          ? "No mapped student pairs are available yet. Add a mapping in Admin → Mappings first."
          : `No ${instantCounterpartLabel} is mapped to your account yet. Ask the admin to map you first.`
      );
      return;
    }
    const selected = instantClassOptions.find(({ assignment }) => String(assignment.id) === String(instantAssignmentId))
      || instantClassOptions[0];
    if (!selected) {
      return;
    }
    setInstantClassMessage("");
    openDirectRoom(selected.assignment);
  }

  function directInviteFor(session) {
    if (!session?.room_id || !/^Direct-\d+$/i.test(String(session.room_id))) {
      return null;
    }
    const viewerRole = String(currentUser?.role || "").trim().toLowerCase();
    const counterpart = viewerRole === "student" ? session.teacher : session.student;
    if (!counterpart) {
      return null;
    }
    const counterpartRole = String(counterpart.role || (viewerRole === "student" ? "teacher" : "student")).trim().toLowerCase();
    const portalPath = counterpartRole === "student" ? "/Student%20portal" : "/Teacher%20portal";
    return {
      link: `${window.location.origin}${portalPath}?room=${encodeURIComponent(session.room_id)}`,
      name: counterpart.full_name || "the other participant",
      phone: counterpart.phone || "",
      email: counterpart.email || ""
    };
  }

  function joinScheduledClass(session) {
    if (!session) {
      return;
    }
    const status = String(session.status || "scheduled").toLowerCase();
    if (status === "cancelled" || status === "done") {
      return;
    }
    const startedSession = {
      ...session,
      platform: MEET_PRODUCT,
      started_at: session.started_at || new Date().toISOString(),
      status: status === "done" ? "done" : "live"
    };
    setActiveMeeting(startedSession);
    pushRoomHistoryEntry();
    setPortalScreen("meet");
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    const identifier = currentLoginIdentifier;
    const password = sessionPasswordRef.current;
    fetch(`${apiBaseUrl}/api/classes/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier,
        password,
        roomId: junnuRoomId(session)
      })
    }).catch(() => {});
  }

  async function leaveMeeting() {
    setActiveMeeting(null);
    navigatePortalView("dashboard");
    if (currentUser && sessionPasswordRef.current) {
      loadMyClasses(currentLoginIdentifier, sessionPasswordRef.current, pushSessionToken);
    }
  }

  function sessionPeopleLabel(session) {
    if (normalizeMeetingKind(session?.kind) === "o2m") {
      const names = [
        ...(session.teachers || []).map((person) => person.full_name),
        ...(session.students || []).map((person) => person.full_name)
      ].filter(Boolean);
      return names.join(", ") || "Group call";
    }
    if (activePortalRole === "teacher") {
      return session?.student?.full_name || "";
    }
    return session?.teacher?.full_name || "";
  }

  function meetingDisplayTitle(session) {
    const subject = String(session?.subject || "").trim();
    if (subject && !/^(1\s*to\s*1\s*class|class)$/i.test(subject)) {
      return subject;
    }
    const participant = sessionPeopleLabel(session);
    return participant ? `Private lesson with ${participant}` : normalizeMeetingKind(session?.kind) === "o2m" ? "Group class" : "Private lesson";
  }

  function educatorNameForSession(session) {
    return session?.teacher?.full_name
      || (session?.teachers || []).map((person) => person?.full_name).filter(Boolean).join(", ")
      || "Educator";
  }

  function subjectForSession(session) {
    const raw = String(session?.subject || session?.title || "").trim();
    if (raw && !/^(instant live class|1\s*to\s*1\s*class|class|o2o class|group class)$/i.test(raw)) {
      return raw;
    }
    return String(session?.teacher?.specialization || session?.student?.subjects || raw || "Class").trim() || "Class";
  }

  function educatorSubjectReference(session) {
    return `${educatorNameForSession(session)} - ${subjectForSession(session)}`;
  }

  function goToHomePage() {
    const fromPortalRole = getRoleFromPathname(window.location.pathname);
    const fromPortal = ["student", "teacher", "admin", "supervisor", "accounts"].includes(fromPortalRole);
    const fromAdmin = ["admin", "supervisor"].includes(fromPortalRole) || (isPrivilegedAccount(currentUser?.role) && portalScreen === "admin-dashboard");
    setPortalScreen("home");
    setRouteRole(null);
    setSignInMenuOpen(false);
    setHomeSlide(0);
    if (decodeURIComponent(window.location.pathname) !== "/") {
      window.history.pushState(fromPortal ? { crablearnFromPortal: true, role: fromPortalRole, fromAdmin } : {}, "", "/");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleLoginSubmit(event) {
    event.preventDefault();
    if (loginBusy) {
      return;
    }
    setLoginBusy(true);
    const form = event.currentTarget;
    const formData = new FormData(event.currentTarget);
    const phone = addCountryCode(String(formData.get("phone") || loginIdentifier || "").trim(), String(formData.get("countryCode") || "+91"));
    const password = String(formData.get("password") || "");
    const totpCode = String(formData.get("totpCode") || "").trim();

    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          phone,
          password,
          role: activeAuthRole,
          ...(totpCode ? { totpCode } : {})
        })
      });

      const payload = await response.json();

      if (!response.ok || !payload.ok) {
        const message = payload.message || "Login failed. Please check your details.";
        if (payload.code === "TOTP_REQUIRED" || payload.code === "TOTP_INVALID") {
          setLoginTotpRequired(true);
        }
        setAuthMessage(message);
        setLoginMessage(message);
        return;
      }

      setLoginTotpRequired(false);
      const signedInUser = payload.student || payload.user || null;
      const signedInRole = String(signedInUser?.role || "").toLowerCase();
      if (["student", "teacher"].includes(signedInRole)) {
        skipInitialClassRefreshRef.current = true;
      }

      setCurrentUser(signedInUser);
      setPushSessionToken(String(payload.sessionToken || ""));
      sessionPasswordRef.current = password;
      if (isPrivilegedAccount(signedInRole)) {
        setAdminPassword(password);
      }
      setMappedRoster(Array.isArray(payload.assignments) ? payload.assignments : []);
      setClassPack(payload.classes || { month_label: "", eligible: 0, pending: 0, sessions: [] });
      setAuthMessage(payload.message || "Signed in successfully.");
      setLoginMessage(payload.message || "Signed in successfully.");
      const privileged = isPrivilegedAccount(signedInRole);
      if (privileged) {
        if (activeAuthRole === "accounts") {
          goToSignInRoute("accounts");
          setPortalScreen("accounts-dashboard");
        } else {
          goToSignInRoute(getPrivilegedPortalRole(signedInRole));
          setAdminWorkspaceTab("people");
          setPortalScreen("admin-dashboard");
        }
      } else if (activeAuthRole === "accounts") {
        if (!canViewAccounts(signedInRole)) {
          setCurrentUser(null);
          setAuthMessage("Accounts is only available to supervisor and accounts users.");
          setLoginMessage("Students and educators cannot open the accounts workspace.");
          return;
        }
        goToSignInRoute("accounts");
        setPortalScreen("accounts-dashboard");
      } else if (activeAuthRole === "teacher") {
        goToSignInRoute("teacher");
        setPortalScreen("dashboard");
      } else if (activeAuthRole === "student" || signedInRole === "student") {
        goToSignInRoute("student");
        setPortalScreen("dashboard");
      } else {
        goToSignInRoute(signedInRole);
        setPortalScreen("login");
      }
      form.reset();
      setLoginIdentifier("");
    } catch (error) {
      setAuthMessage("Login service is unavailable. Please check the API server and try again.");
    } finally {
      setLoginBusy(false);
    }
  }

  async function applyGoogleSession(credential) {
    if (!credential) {
      return;
    }
    setGoogleAuthLoading(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential, role: activeAuthRole === "teacher" ? "teacher" : "student" })
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        const message = payload.message || "Google sign-in could not be completed.";
        setLoginMessage(message);
        setAuthMessage(message);
        return;
      }
      const signedInUser = payload.student || payload.user || null;
      const signedInRole = String(signedInUser?.role || "").toLowerCase();
      if (!signedInUser) {
        setLoginMessage("Google sign-in did not return an account. Please use your password.");
        return;
      }
      setCurrentUser(signedInUser);
      setPushSessionToken(String(payload.sessionToken || ""));
      sessionPasswordRef.current = "";
      if (["student", "teacher"].includes(signedInRole)) {
        skipInitialClassRefreshRef.current = true;
      }
      setMappedRoster(Array.isArray(payload.assignments) ? payload.assignments : []);
      setClassPack(payload.classes || { month_label: "", eligible: 0, pending: 0, sessions: [] });
      setAuthMessage(payload.message || "Signed in with Google.");
      setLoginMessage(payload.message || "Signed in with Google.");
      setLoginTotpRequired(false);
      setAuthMode("login");
      goToSignInRoute(signedInRole === "teacher" ? "teacher" : "student");
      setPortalScreen("dashboard");
    } catch (_error) {
      const message = "Google sign-in service is unavailable. Please try again or use your password.";
      setLoginMessage(message);
      setAuthMessage(message);
    } finally {
      setGoogleAuthLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    if (googleAuthLoading) {
      return;
    }
    setGoogleAuthLoading(true);
    try {
      const result = await signInWithGoogleAccount();
      if (result?.redirecting) {
        return;
      }
      await applyGoogleSession(result?.credential);
    } catch (error) {
      const message = googleAuthErrorMessage(error);
      setLoginMessage(message);
      setAuthMessage(message);
      setGoogleAuthLoading(false);
    }
  }

  async function loadSecurityStatus() {
    if (!pushSessionToken) {
      setSecurityStatus({ loading: false, error: "Please sign in again to manage authentication settings.", email: "", totpEnabled: false, totpAvailable: false });
      return;
    }
    setSecurityStatus((previous) => ({ ...previous, loading: true, error: "" }));
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/security`, {
        headers: { Authorization: `Bearer ${pushSessionToken}` }
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        setSecurityStatus({ loading: false, error: payload.message || "Could not load your security settings.", email: "", totpEnabled: false, totpAvailable: false });
        return;
      }
      setSecurityStatus({
        loading: false,
        error: "",
        email: String(payload.email || ""),
        totpEnabled: Boolean(payload.totpEnabled),
        totpAvailable: payload.totpAvailable !== false,
        confirmedAt: payload.confirmedAt || null
      });
    } catch (_error) {
      setSecurityStatus({ loading: false, error: "Could not load your security settings right now.", email: "", totpEnabled: false, totpAvailable: false });
    }
  }

  async function handleTotpSetupStart() {
    if (securityBusy) {
      return;
    }
    setSecurityBusy(true);
    setSecurityMessage("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/totp/setup/start`, {
        method: "POST",
        headers: { Authorization: `Bearer ${pushSessionToken}`, "Content-Type": "application/json" },
        body: "{}"
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        setSecurityMessage(payload.message || "Could not start authenticator setup.");
        return;
      }
      setTotpSetup(payload);
      setTotpSetupCode("");
      setSecurityMessage("Scan the QR code with your authenticator app, then enter the 6-digit code it shows.");
    } catch (_error) {
      setSecurityMessage("Authenticator setup is unavailable right now. Please try again.");
    } finally {
      setSecurityBusy(false);
    }
  }

  async function handleTotpSetupConfirm(event) {
    event.preventDefault();
    if (securityBusy) {
      return;
    }
    setSecurityBusy(true);
    setSecurityMessage("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/totp/setup/confirm`, {
        method: "POST",
        headers: { Authorization: `Bearer ${pushSessionToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ code: totpSetupCode })
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        setSecurityMessage(payload.message || "That authenticator code did not work.");
        return;
      }
      setTotpSetup(null);
      setTotpSetupCode("");
      setSecurityMessage(payload.message || "Authenticator app enabled.");
      await loadSecurityStatus();
    } catch (_error) {
      setSecurityMessage("Could not confirm the authenticator code right now.");
    } finally {
      setSecurityBusy(false);
    }
  }

  async function handleTotpDisable(event) {
    event.preventDefault();
    if (securityBusy) {
      return;
    }
    setSecurityBusy(true);
    setSecurityMessage("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/totp/disable`, {
        method: "POST",
        headers: { Authorization: `Bearer ${pushSessionToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ code: totpDisableCode })
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        setSecurityMessage(payload.message || "Could not turn off the authenticator app.");
        return;
      }
      setTotpDisableCode("");
      setSecurityMessage(payload.message || "Authenticator app disabled.");
      await loadSecurityStatus();
    } catch (_error) {
      setSecurityMessage("Could not turn off the authenticator app right now.");
    } finally {
      setSecurityBusy(false);
    }
  }

  async function handleChangePassword(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const identifier = addCountryCode(String(formData.get("identifier") || "").trim(), String(formData.get("countryCode") || "+91"));
    const otp = String(formData.get("otp") || "");
    const newPassword = String(formData.get("newPassword") || "");
    const confirmPassword = String(formData.get("confirmPassword") || "");
    if (newPassword !== confirmPassword) {
      setLoginMessage("New password and Confirm password do not match.");
      return;
    }
    try {
      const endpoint = passwordRequestId ? "/api/auth/change-password/complete" : "/api/auth/change-password";
      const body = passwordRequestId
        ? { requestId: passwordRequestId, otp, newPassword }
        : { identifier, newPassword, role: activeAuthRole === "teacher" ? "teacher" : "student" };
      const response = await fetch(`${apiBaseUrl}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const payload = await response.json();
      setLoginMessage(payload.message || (response.ok ? "Password changed." : "Could not change password."));
      if (response.ok && payload.ok) {
        if (payload.requestId) {
          setPasswordRequestId(String(payload.requestId));
          setPasswordOtpResending(false);
          setAuthMode("change-password");
        } else {
          setPasswordRequestId("");
          setPasswordOtpResending(false);
          setAuthMode("login");
        }
      } else if (["REQUEST_DENIED", "REQUEST_ALREADY_COMPLETED", "REQUEST_NOT_FOUND"].includes(payload.code)) {
        setPasswordRequestId("");
        setPasswordOtpResending(false);
      }
    } catch (_error) {
      setLoginMessage("Password service is unavailable. Please try again.");
    }
  }

  async function handleResendPasswordOtp() {
    if (!passwordRequestId || passwordOtpResending) {
      return;
    }
    setPasswordOtpResending(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/change-password/resend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: passwordRequestId })
      });
      const payload = await response.json();
      setLoginMessage(payload.message || (response.ok ? "A new verification code was sent." : "Could not resend the code."));
      if (!response.ok && ["REQUEST_DENIED", "REQUEST_ALREADY_COMPLETED", "REQUEST_NOT_FOUND"].includes(payload.code)) {
        setPasswordRequestId("");
      }
    } catch (_error) {
      setLoginMessage("Could not resend the code right now. Please try again.");
    } finally {
      setPasswordOtpResending(false);
    }
  }

  async function handleRegisterSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(event.currentTarget);
    const firstName = String(formData.get("first_name") || "").trim();
    const lastName = String(formData.get("last_name") || "").trim();
    const fullName = String(formData.get("fullName") || `${firstName} ${lastName}`).trim();
    const email = String(formData.get("email") || "").trim();
    const phone = addCountryCode(String(formData.get("phone") || ""), String(formData.get("countryCode") || "+91"));
    const dateOfBirth = String(formData.get("dob") || "").trim();
    const gender = String(formData.get("gender") || "").trim();
    const addressLine1 = String(formData.get("address_line1") || "").trim();
    const addressLine2 = String(formData.get("address_line2") || "").trim();
    const country = String(formData.get("country") || "").trim();
    const postalCode = String(formData.get("postal_code") || "").trim();
    const qualification = String(formData.get("qualification") || "").trim();
    const specialization = String(formData.get("specialization") || "").trim();
    const password = String(formData.get("password") || "");
    const confirmPassword = String(formData.get("confirm_password") || "");
    const isFullRegistration = formData.has("address_line1");

    if (!fullName) {
      setLoginMessage("Enter your full name to continue.");
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setLoginMessage("Enter a valid email address. Email is used for sign-in recovery and Google Sign-In.");
      return;
    }
    if (!phone) {
      setLoginMessage("Enter your phone number to continue.");
      return;
    }
    if (!isValidPhoneValue(phone)) {
      setLoginMessage("Enter a valid phone number for the selected country.");
      return;
    }
    if (!password) {
      setLoginMessage("Enter a password to create your account.");
      return;
    }
    if (!confirmPassword) {
      setLoginMessage("Enter your new password again in Confirm password.");
      return;
    }
    if (password !== confirmPassword) {
      setLoginMessage("Password and Confirm password do not match.");
      return;
    }
    if (isFullRegistration) {
      if (!addressLine1 || !addressLine2 || !country || !postalCode) {
        setLoginMessage("Complete all address fields before signing up.");
        return;
      }
      if (registrationRole === "student" && (!dateOfBirth || !gender)) {
        setLoginMessage("Enter your date of birth and select a gender to continue.");
        return;
      }
    }
    if (registrationRole === "teacher" && (!qualification || !specialization)) {
      setLoginMessage("Educator accounts need both a qualification and a specialization.");
      return;
    }

    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          fullName,
          firstName,
          lastName,
          email,
          phone,
          dateOfBirth,
          gender,
          addressLine1,
          addressLine2,
          country,
          postalCode,
          qualification,
          specialization,
          password,
          role: registrationRole,
          requireCompleteProfile: isFullRegistration
        })
      });

      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        setLoginMessage(payload.message || "Registration failed. Please verify your details.");
        return;
      }

      setLoginMessage(payload.message || "Account created. You can sign in now.");
      setAuthMode("login");
      form.reset();
    } catch (error) {
      setLoginMessage("Registration service is unavailable. Please check the API server and try again.");
    }
  }

  async function handleCallbackSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(event.currentTarget);
    const parentName = String(formData.get("parentName") || "");
    const parentPhone = String(formData.get("parentPhone") || "");
    const program = String(formData.get("program") || "");
    const message = String(formData.get("message") || "");

    try {
      const response = await fetch(`${apiBaseUrl}/api/callback-requests`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          parentName,
          parentPhone,
          program,
          message
        })
      });

      const payload = await response.json();

      if (!response.ok || !payload.ok) {
        setCallbackMessage(payload.message || "Could not submit callback request right now.");
        return;
      }

      setCallbackMessage(payload.message || "Callback request saved successfully.");
      form.reset();
    } catch (error) {
      setCallbackMessage("Callback service is unavailable. Please check the API server and try again.");
    }
  }

  async function runAdminAction(endpoint, payload) {
    if (!currentUser) {
      setAdminActionMessage("Please sign in as admin or supervisor first.");
      return null;
    }

    if (!adminPassword) {
      setAdminActionMessage("Enter your admin/supervisor password to continue.");
      return null;
    }

    try {
      const response = await fetch(`${apiBaseUrl}${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          adminIdentifier: currentUser.full_name || currentUser.phone,
          adminPassword,
          requireCompleteProfile: true,
          ...payload
        })
      });

      const result = await response.json();
      if (!response.ok || !result.ok) {
        setAdminActionMessage(result.message || "Admin action failed.");
        return null;
      }

      setAdminActionMessage(result.message || "Admin action completed.");
      return result;
    } catch (error) {
      setAdminActionMessage("Admin service is unavailable. Please check API and try again.");
      return null;
    }
  }

  function openEditAccount(person) {
    if (!canEditAdminPerson(person)) {
      return;
    }
    setAdminPeopleNotice("");
    setEditingAccount(person);
  }

  async function handleAdminUpdateAccount(payload) {
    if (!currentUser) {
      throw new Error("Please sign in as admin or supervisor first.");
    }
    if (!adminPassword) {
      throw new Error("Enter your admin/supervisor password to continue.");
    }
    let response;
    try {
      response = await fetch(`${apiBaseUrl}/api/admin/users/update`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          adminIdentifier: currentUser.full_name || currentUser.phone,
          adminPassword,
          requireCompleteProfile: true,
          ...payload
        })
      });
    } catch (error) {
      throw new Error("Admin service is unavailable. Please check API and try again.");
    }

    let result = null;
    try {
      result = await response.json();
    } catch (error) {
      result = null;
    }
    if (!response.ok || !result?.ok) {
      throw new Error(result?.message || "Could not update the account.");
    }

    setEditingAccount(null);
    setAdminActionMessage(result.message || "Account profile updated.");
    await handleAdminListUsers();
    setAdminPeopleNotice(result.message || "Account profile updated.");
    return result;
  }

  async function handleAdminAddAccount(payload) {
    if (!currentUser) {
      throw new Error("Please sign in as admin or supervisor first.");
    }
    if (!adminPassword) {
      throw new Error("Enter your admin/supervisor password to continue.");
    }
    let response;
    try {
      response = await fetch(`${apiBaseUrl}/api/admin/users`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adminIdentifier: currentUser.full_name || currentUser.phone,
          adminPassword,
          ...payload
        })
      });
    } catch (error) {
      throw new Error("Admin service is unavailable. Please check API and try again.");
    }
    let result = null;
    try {
      result = await response.json();
    } catch (error) {
      result = null;
    }
    if (!response.ok || !result?.ok) {
      throw new Error(result?.message || "Could not add the new account.");
    }
    setAddAccountRole(null);
    setAdminActionMessage(result.message || "Account added.");
    await handleAdminListUsers();
    setAdminPeopleNotice(result.message || "Account added.");
    return result;
  }

  function openOffboardPerson(person) {
    setOffboardError("");
    setOffboardingPerson(person);
  }

  async function handleOffboardPerson(action) {
    if (!offboardingPerson || offboardBusy) {
      return;
    }
    if (!currentUser) {
      setOffboardError("Please sign in as admin or supervisor first.");
      return;
    }
    if (!adminPassword) {
      setOffboardError("Enter your admin/supervisor password to continue.");
      return;
    }
    const person = offboardingPerson;
    setOffboardBusy(true);
    setOffboardError("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/admin/users/offboard`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adminIdentifier: currentUser.full_name || currentUser.phone,
          adminPassword,
          targetRole: person.role,
          targetSource: person.loginUser?.accountSource || (person.rosterEntry ? "roster" : "local"),
          targetId: person.loginUser?.id,
          targetIdentifier: person.identifier,
          action
        })
      });
      let result = null;
      try {
        result = await response.json();
      } catch (error) {
        result = null;
      }
      if (!response.ok || !result?.ok) {
        throw new Error(result?.message || "Could not update the account status.");
      }
      setOffboardBusy(false);
      setOffboardingPerson(null);
      setAdminActionMessage(result.message || "Account status updated.");
      await handleAdminListUsers();
      setAdminPeopleNotice(result.message || "Account status updated.");
    } catch (error) {
      setOffboardBusy(false);
      setOffboardError(error.message || "Could not update the account status. Please try again.");
    }
  }

  async function handleAdminListUsers() {
    setAdminUsersLoading(true);
    setAdminPeopleNotice("");
    const result = await runAdminAction("/api/admin/users/list", {});
    if (result?.ok && Array.isArray(result.users)) {
      setAdminUsers(result.users);
      if (Array.isArray(result.assignments)) {
        setMappedRoster(result.assignments);
      }
      if (Array.isArray(result.classes)) {
        setAdminClasses(result.classes);
      }
      if (result.accountsRoster) {
        setAdminRoster({
          students: Array.isArray(result.accountsRoster.students) ? result.accountsRoster.students : [],
          teachers: Array.isArray(result.accountsRoster.teachers) ? result.accountsRoster.teachers : [],
          mappings: Array.isArray(result.accountsRoster.mappings) ? result.accountsRoster.mappings : []
        });
      }
      setPasswordChangeRequests(Array.isArray(result.passwordChangeRequests) ? result.passwordChangeRequests : []);
      if (result.approvalContacts?.admin || result.approvalContacts?.supervisor) {
        setApprovalContacts({
          admin: {
            phone: result.approvalContacts?.admin?.phone || "+919787001217",
            email: result.approvalContacts?.admin?.email || "padmaja.vamsee@gmail.com"
          },
          supervisor: {
            phone: result.approvalContacts?.supervisor?.phone || "+919873762244",
            email: result.approvalContacts?.supervisor?.email || "vrvamsee@gmail.com"
          }
        });
      }
      setRowActionStatus((prev) => {
        const next = {};
        for (const user of result.users) {
          if (prev[user.phone]) {
            next[user.phone] = prev[user.phone];
          }
        }
        return next;
      });
    }
    setAdminUsersLoading(false);
  }

  useEffect(() => {
    if (!currentUser || !isAdmin) {
      return;
    }
    if (portalScreen === "admin-dashboard" || portalScreen === "requests" || portalScreen === "schedule") {
      handleAdminListUsers();
    }
  }, [portalScreen, currentUser?.id, isAdmin]);

  async function loadAdminLiveRooms() {
    if (!currentUser || !adminPassword) {
      return;
    }
    setAdminLiveRoomsBusy(true);
    setAdminLiveRoomsError("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/admin/live-rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adminIdentifier: currentUser.full_name || currentUser.phone,
          adminPassword
        })
      });
      const payload = await response.json();
      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.message || "Could not load active classrooms.");
      }
      setAdminLiveRooms(Array.isArray(payload.rooms) ? payload.rooms : []);
    } catch (error) {
      setAdminLiveRoomsError(error.message || "Could not load active classrooms.");
    } finally {
      setAdminLiveRoomsBusy(false);
    }
  }

  useEffect(() => {
    if (!currentUser || !isAdmin || !adminPassword) {
      return undefined;
    }
    if (portalScreen !== "admin-dashboard" || adminWorkspaceTab !== "classes") {
      return undefined;
    }
    loadAdminLiveRooms();
    const timer = window.setInterval(loadAdminLiveRooms, 12000);
    return () => window.clearInterval(timer);
  }, [portalScreen, adminWorkspaceTab, currentUser?.id, adminPassword, isAdmin]);

  useEffect(() => {
    setAdminPeoplePage(1);
  }, [adminPeopleFilter, adminPeopleStatusFilter, adminPeopleSearch, adminPeopleSort]);

  useEffect(() => {
    if (portalScreen !== "admin-dashboard" || adminWorkspaceTab !== "people" || adminPeoplePageSize !== "auto") {
      return undefined;
    }
    const wrap = adminPeopleTableWrapRef.current;
    if (!wrap) {
      return undefined;
    }
    let frame = 0;
    const measure = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const head = wrap.querySelector("thead");
        const row = wrap.querySelector("tbody tr.admin-data-row");
        if (!row) {
          return;
        }
        const headHeight = head ? head.getBoundingClientRect().height : 0;
        const rowHeight = row.getBoundingClientRect().height;
        if (!rowHeight) {
          return;
        }
        const fit = Math.max(3, Math.floor((wrap.clientHeight - headHeight - 2) / rowHeight));
        setAdminAutoPeopleRows((current) => (current === fit ? current : fit));
      });
    };
    measure();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(wrap);
    const table = wrap.querySelector("table");
    if (table) {
      observer?.observe(table);
    }
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      window.cancelAnimationFrame(frame);
    };
  }, [portalScreen, adminWorkspaceTab, adminPeoplePageSize, adminFilteredPeople.length]);

  useEffect(() => {
    setAdminClassPage(1);
  }, [adminClassFilter, adminClassSearch, adminClassSort]);

  useEffect(() => {
    setAdminRosterMappingPage(1);
  }, [adminRosterMappingSearch, adminRosterMappingSort]);

  function openAdminPeople(roleFilter = "all") {
    syncAdminTabUrl("people");
    setAdminWorkspaceTab("people");
    setAdminPeopleFilter(roleFilter);
    setAdminPeopleStatusFilter("all");
    setAdminPeopleSearch("");
    setAdminPeoplePage(1);
    setExpandedAdminPersonKey("");
    setExpandedAdminClassKey("");
  }

  function openAdminTab(tab) {
    if (tab === "accounts" && !canAccessAccountsPage) {
      setAdminActionMessage("Accounts is only available to admin and supervisor accounts.");
      return;
    }
    syncAdminTabUrl(tab);
    setAdminWorkspaceTab(tab);
    setExpandedAdminPersonKey("");
    setExpandedAdminClassKey("");
  }

  function handleAdminRefresh() {
    handleAdminListUsers();
    if (adminWorkspaceTab === "accounts") {
      setAdminAccountsRefreshKey((current) => current + 1);
    }
  }

  function clearAdminPeopleFilters() {
    setAdminPeopleFilter("all");
    setAdminPeopleStatusFilter("all");
    setAdminPeopleSearch("");
    setAdminPeoplePage(1);
  }

  function applyAdminPeoplePageSize(nextValue) {
    setAdminPeoplePageSize(nextValue);
    setAdminPeoplePage(1);
    try {
      window.localStorage.setItem("crablearn-admin-people-page-size-v2", String(nextValue));
    } catch (error) {
      // The preference simply falls back to the default if storage is unavailable.
    }
  }

  function handleAdminPeoplePageSizeChange(event) {
    const value = event.target.value;
    applyAdminPeoplePageSize(value === "all" || value === "auto" ? value : Number(value));
  }

  function sortAdminPeople(column) {
    setAdminPeopleSort((current) => ({
      key: column,
      direction: current.key === column && current.direction === "asc" ? "desc" : "asc"
    }));
  }

  function sortAdminClasses(column) {
    setAdminClassSort((current) => ({
      key: column,
      direction: current.key === column
        ? (current.direction === "asc" ? "desc" : "asc")
        : (column === "starts_at" ? "desc" : "asc")
    }));
  }

  function sortAdminLiveMappings(column) {
    setAdminLiveMappingSort((current) => ({
      key: column,
      direction: current.key === column && current.direction === "asc" ? "desc" : "asc"
    }));
  }

  function sortAdminRosterMappings(column) {
    setAdminRosterMappingSort((current) => ({
      key: column,
      direction: current.key === column && current.direction === "asc" ? "desc" : "asc"
    }));
  }

  function toggleAdminPersonDetails(key) {
    setExpandedAdminPersonKey((current) => current === key ? "" : key);
  }

  function toggleAdminClassDetails(key) {
    setExpandedAdminClassKey((current) => current === key ? "" : key);
  }

  function openAdminPersonClasses(person) {
    openAdminTab("classes");
    setAdminClassFilter("all");
    setAdminClassSearch(person.loginUser?.full_name || person.fullName);
    setAdminClassSort({ key: "starts_at", direction: "desc" });
    setAdminClassPage(1);
  }

  function openAdminPersonMappings(person) {
    openAdminTab("mappings");
    setAdminRosterMappingSearch(person.rosterEntry?.student_name || person.rosterEntry?.teacher_name || "");
    setAdminRosterMappingSort({ key: "student", direction: "asc" });
    setAdminRosterMappingPage(1);
  }

  async function handleMapAssignment(event) {
    event.preventDefault();
    const parseChoice = (value) => {
      const [source, ...rest] = String(value || "").split(":");
      const raw = rest.join(":");
      if (source === "roster") {
        return { source, rosterId: raw };
      }
      return { source: source || "local", id: Number(raw) };
    };
    const studentChoice = parseChoice(mapStudentId);
    const teacherChoice = parseChoice(mapTeacherId);
    const invalidChoice = (choice) => (choice.source === "roster" ? !choice.rosterId : !Number.isFinite(choice.id));
    if (invalidChoice(studentChoice) || invalidChoice(teacherChoice)) {
      setAssignmentMessage("Choose one student and one educator to map.");
      return;
    }
    if ((studentChoice.source === "roster" || teacherChoice.source === "roster") && mapNewPassword.length < 6) {
      setAssignmentMessage("Set a temporary password of at least 6 characters for the new roster login.");
      return;
    }
    const result = await runAdminAction("/api/admin/assignments", {
      studentId: studentChoice.id,
      studentSource: studentChoice.source,
      studentRosterId: studentChoice.rosterId || "",
      teacherId: teacherChoice.id,
      teacherSource: teacherChoice.source,
      teacherRosterId: teacherChoice.rosterId || "",
      newPassword: mapNewPassword || ""
    });
    if (result?.ok) {
      setAssignmentMessage(result.message || "Student mapped with educator.");
      if (Array.isArray(result.assignments)) {
        setMappedRoster(result.assignments);
      }
      setMapStudentId("");
      setMapTeacherId("");
      setMapNewPassword("");
    } else {
      setAssignmentMessage(result?.message || "Could not save the mapping. Check supervisor password and try again.");
    }
  }

  async function handleRemoveAssignment(assignmentId) {
    const result = await runAdminAction(`/api/admin/assignments/${encodeURIComponent(assignmentId)}/remove`, {});
    if (result?.ok) {
      setAssignmentMessage(result.message || "Mapping removed.");
      if (Array.isArray(result.assignments)) {
        setMappedRoster(result.assignments);
      }
    }
  }

  async function handleSyncRosterMappings(event) {
    event.preventDefault();
    if (rosterSyncPassword.length < 6) {
      setRosterSyncMessage("Set a temporary password of at least 6 characters before importing roster mappings.");
      return;
    }
    setAdminRosterSyncing(true);
    try {
      const result = await runAdminAction("/api/admin/assignments/sync-roster", {
        newPassword: rosterSyncPassword
      });
      if (result?.ok) {
        setRosterSyncMessage(result.message || "Roster mappings imported.");
        if (Array.isArray(result.assignments)) {
          setMappedRoster(result.assignments);
        }
        setRosterSyncPassword("");
      } else {
        setRosterSyncMessage(result?.message || "Could not import Accounts roster mappings.");
      }
    } finally {
      setAdminRosterSyncing(false);
    }
  }

  function toggleMeetingPerson(list, setter, id) {
    const value = Number(id);
    setter(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  }

  async function handleScheduleMeeting(event) {
    event.preventDefault();
    if ((!sessionPasswordRef.current && !pushSessionToken) || !currentUser) {
      setMeetingMessage("Sign in again to schedule a call.");
      return;
    }
    const startsAt = toMeetingStartIso(meetingStart);
    if (!startsAt) {
      setMeetingMessage("Choose a valid start date and time.");
      return;
    }
    const isGroup = meetingKind === "o2m";
    const studentIds = (currentUserRole === "student" ? [Number(currentUser.id)] : (isGroup ? meetingStudentIds : [Number(meetingStudentId)]))
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0);
    const teacherIds = (
      currentUserRole === "student"
        ? [Number(meetingTeacherId)]
        : isGroup
        ? (isAdmin ? meetingTeacherIds : [currentUser.id])
        : [isAdmin ? Number(meetingTeacherId) : currentUser.id]
    )
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0);
    if (!studentIds.length) {
      setMeetingMessage("Select at least one student.");
      return;
    }
    if (!teacherIds.length) {
      setMeetingMessage(isAdmin ? "Select an educator for this class." : "Your educator account is required to schedule.");
      return;
    }
    if (isGroup && (studentIds.length < 2 || teacherIds.length !== 1)) {
      setMeetingMessage("o2m needs one educator and at least two students.");
      return;
    }
    try {
      const response = await fetch(`${apiBaseUrl}/api/meetings`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(pushSessionToken ? { Authorization: `Bearer ${pushSessionToken}` } : {})
        },
        body: JSON.stringify({
          identifier: currentLoginIdentifier,
          password: sessionPasswordRef.current || "",
          title: meetingTitle,
          kind: meetingKind,
          startsAt,
          durationMin: Number(meetingDuration),
          recurrence: meetingRecurrence,
          occurrences: Number(meetingOccurrences),
          platform: MEET_PRODUCT,
          studentIds,
          teacherIds
        })
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        setMeetingMessage(payload.message || "Could not schedule the call.");
        return;
      }
      setMeetingMessage(payload.message || "Call scheduled.");
      if (payload.classes) {
        setClassPack(payload.classes);
      }
      setMeetingTitle("");
      setMeetingStart("");
      setMeetingStudentId("");
      setMeetingTeacherId("");
      setMeetingStudentIds([]);
      setMeetingTeacherIds([]);
      setMeetingRecurrence("none");
    } catch (_error) {
      setMeetingMessage("Meeting service is unavailable. Restart the API and try again.");
    }
  }

  async function handleRowApproveUser(phone) {
    const safePhone = String(phone || "").trim();
    if (!safePhone) {
      setAdminActionMessage("Target phone is required.");
      return;
    }

    const result = await runAdminAction(`/api/admin/users/${encodeURIComponent(safePhone)}/approve`, {});
    if (result?.ok) {
      setRowActionStatus((prev) => ({
        ...prev,
        [safePhone]: { type: "success", message: "User approved successfully." }
      }));
      await handleAdminListUsers();
    } else {
      setRowActionStatus((prev) => ({
        ...prev,
        [safePhone]: { type: "error", message: "Approval failed. Check admin credentials and try again." }
      }));
    }
  }

  async function handleRowDenyUser(phone) {
    const safePhone = String(phone || "").trim();
    if (!safePhone) {
      setAdminActionMessage("Target phone is required.");
      return;
    }

    const result = await runAdminAction(`/api/admin/users/${encodeURIComponent(safePhone)}/deny`, {});
    if (result?.ok) {
      setRowActionStatus((prev) => ({
        ...prev,
        [safePhone]: { type: "success", message: "User denied successfully." }
      }));
      await handleAdminListUsers();
    } else {
      setRowActionStatus((prev) => ({
        ...prev,
        [safePhone]: { type: "error", message: "Deny action failed. Check admin credentials and try again." }
      }));
    }
  }

  async function handleRowResetPassword(phone) {
    const safePhone = String(phone || "").trim();
    const nextPassword = String(rowResetPasswords[safePhone] || "");

    if (!safePhone || !nextPassword) {
      setAdminActionMessage("Provide a new password for the selected user.");
      return;
    }

    const result = await runAdminAction(`/api/admin/users/${encodeURIComponent(safePhone)}/reset-password`, {
      newPassword: nextPassword
    });

    if (result?.ok) {
      setRowResetPasswords((prev) => ({ ...prev, [safePhone]: "" }));
      setRowActionStatus((prev) => ({
        ...prev,
        [safePhone]: { type: "success", message: "Password reset successfully." }
      }));
      await handleAdminListUsers();
    } else {
      setRowActionStatus((prev) => ({
        ...prev,
        [safePhone]: { type: "error", message: "Reset failed. Check admin credentials and try again." }
      }));
    }
  }

  async function handleReviewPasswordRequest(requestId, decision) {
    const result = await runAdminAction(`/api/admin/password-change-requests/${encodeURIComponent(requestId)}/${decision}`, {});
    if (result?.ok) {
      await handleAdminListUsers();
      setAdminActionMessage(result.message || `Password change request ${decision}.`);
    }
  }

  async function handleAdminCreateUser(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(event.currentTarget);
    const fullName = String(formData.get("fullName") || "").trim();
    const phone = String(formData.get("phone") || "").trim();
    const password = String(formData.get("password") || "");
    const role = String(formData.get("role") || "student");

    const result = await runAdminAction("/api/admin/users", {
      fullName,
      phone,
      password,
      role,
      status: "approved"
    });

    if (result?.ok) {
      form.reset();
      await handleAdminListUsers();
    }
  }

  async function handleAdminApproveUser(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(event.currentTarget);
    const phone = String(formData.get("phone") || "").trim();
    if (!phone) {
      setAdminActionMessage("Target phone is required.");
      return;
    }

    const result = await runAdminAction(`/api/admin/users/${encodeURIComponent(phone)}/approve`, {});
    if (result?.ok) {
      form.reset();
      await handleAdminListUsers();
    }
  }

  async function handleAdminResetPassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(event.currentTarget);
    const phone = String(formData.get("phone") || "").trim();
    const newPassword = String(formData.get("newPassword") || "");
    if (!phone || !newPassword) {
      setAdminActionMessage("Target phone and new password are required.");
      return;
    }

    const result = await runAdminAction(`/api/admin/users/${encodeURIComponent(phone)}/reset-password`, { newPassword });
    if (result?.ok) {
      form.reset();
      await handleAdminListUsers();
    }
  }

  function goToSignInRoute(role = "student") {
    const nextRole = signInRoutes[role] ? role : "student";
    const nextPath = signInRoutes[nextRole];
    const currentPath = decodeURIComponent(window.location.pathname);
    const currentTab = new URLSearchParams(window.location.search).get("tab");
    const preserveTab = currentPath === nextPath && ADMIN_WORKSPACE_TAB_IDS.includes(currentTab);
    const target = `${encodeURI(nextPath)}${preserveTab ? `?tab=${currentTab}` : ""}`;
    if (`${window.location.pathname}${window.location.search}` !== target) {
      window.history.pushState({}, "", target);
    }
    setRouteRole(nextRole);
    if (!currentUser && !["admin", "supervisor"].includes(nextRole)) {
      setPortalScreen("login");
    }
  }

  function navigatePortalView(screen, options = {}) {
    if (!PORTAL_SCREEN_VIEWS[screen]) {
      setPortalScreen(screen);
      return;
    }
    const requestedRole = options.role || activePortalRole;
    const nextRole = signInProfiles[requestedRole] ? requestedRole : (signInProfiles[activePortalRole] ? activePortalRole : "student");
    const target = `${getPortalPathForRole(nextRole)}${getPortalSearchForScreen(screen, isPrivilegedAccount(currentUser?.role))}`;
    if (`${window.location.pathname}${window.location.search}` !== target) {
      if (options.replace) {
        window.history.replaceState({}, "", target);
      } else {
        window.history.pushState({}, "", target);
      }
    }
    setPortalScreen(screen);
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }

  function getAdminPortalRoleForUrl() {
    if (isPrivilegedAccount(currentUser?.role)) {
      return getPrivilegedPortalRole(currentUser.role);
    }
    const pathRole = getRoleFromPathname(window.location.pathname);
    if (["admin", "supervisor"].includes(pathRole)) {
      return pathRole;
    }
    return "admin";
  }

  function syncAdminTabUrl(tab, options = {}) {
    const role = ["admin", "supervisor"].includes(options.role)
      ? options.role
      : getAdminPortalRoleForUrl();
    const target = getAdminTabUrl(tab, role);
    if (`${window.location.pathname}${window.location.search}` !== target) {
      if (options.replace) {
        window.history.replaceState({}, "", target);
      } else {
        window.history.pushState({}, "", target);
      }
    }
  }

  function openWorkspace(role) {
    if (role === "accounts") {
      if (!canViewAccounts(currentUser?.role)) {
        setAuthMessage("Students and educators cannot open the accounts workspace.");
        return;
      }
      goToSignInRoute("accounts");
      setPortalScreen("accounts-dashboard");
      return;
    }
    if (role === "admin") {
      const privilegedRole = getPrivilegedPortalRole(currentUser?.role);
      goToSignInRoute(privilegedRole);
      setAdminWorkspaceTab("people");
      setPortalScreen("admin-dashboard");
      return;
    }
    if (role === "requests") {
      const privilegedRole = getPrivilegedPortalRole(currentUser?.role);
      goToSignInRoute(privilegedRole);
      setAuditFilter("all");
      setPortalScreen("requests");
      return;
    }
    if (isPrivilegedAccount(currentUser?.role)) {
      const nextRole = signInProfiles[role] ? role : (signInProfiles[activePortalRole] ? activePortalRole : "student");
      const target = `${getPortalPathForRole(nextRole)}?view=classes`;
      if (`${window.location.pathname}${window.location.search}` !== target) {
        window.history.pushState({}, "", target);
      }
      setRouteRole(nextRole);
      setSignInRole(nextRole);
      setPortalScreen("dashboard");
      return;
    }
    goToSignInRoute(role);
    setPortalScreen("dashboard");
  }

  function returnToPortal(role = currentUserRole) {
    if (!currentUser || !["student", "teacher"].includes(role)) {
      openWorkspace(role);
      return;
    }
    setSignInMenuOpen(false);
    setOpenNav(null);
    const historyState = window.history.state;
    if (historyState?.crablearnFromPortal && historyState.role === role) {
      window.history.back();
      return;
    }
    const lastScreen = readLastPortalView(role, currentUser.id);
    const target = `${getPortalPathForRole(role)}${getPortalSearchForScreen(lastScreen, isPrivilegedAccount(currentUser.role))}`;
    if (`${window.location.pathname}${window.location.search}` !== target) {
      window.history.pushState({}, "", target);
    }
    setRouteRole(role);
    setSignInRole(role);
    setPortalScreen(lastScreen);
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }

  function returnToAdminWorkspace() {
    if (!currentUser || !isPrivilegedAccount(currentUser.role)) {
      return;
    }
    setSignInMenuOpen(false);
    setOpenNav(null);
    const historyState = window.history.state;
    if (historyState?.fromAdmin) {
      window.history.back();
      return;
    }
    let saved = null;
    try {
      saved = JSON.parse(window.sessionStorage.getItem(lastAdminViewKey(currentUser.id)) || "null");
    } catch (_error) {
      saved = null;
    }
    const tab = ADMIN_WORKSPACE_TAB_IDS.includes(saved?.tab) ? saved.tab : "people";
    const role = getPrivilegedPortalRole(currentUser.role);
    const target = getAdminTabUrl(tab, role);
    if (`${window.location.pathname}${window.location.search}` !== target) {
      window.history.pushState({}, "", target);
    }
    setRouteRole(role);
    setAdminWorkspaceTab(tab);
    setPortalScreen("admin-dashboard");
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }

  function goToLoginPanel(role = "student", mode = "login") {
    const nextRole = signInProfiles[role] ? role : "student";
    setSignInRole(nextRole);
    setLoginIdentifier("");
    setAuthMode(mode);
    setLoginTotpRequired(false);
    setGoogleAuthLoading(false);
    setPortalScreen("login");
    goToSignInRoute(nextRole);
    const loginSection = document.getElementById("portal") || document.getElementById("contact");
    if (loginSection) {
      loginSection.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function shiftEducatorWhy(direction) {
    const viewport = whyViewportRef.current;
    if (!viewport) {
      return;
    }
    const card = viewport.querySelector(".why-card");
    const amount = card ? card.getBoundingClientRect().width + 16 : viewport.clientWidth * 0.4;
    viewport.scrollBy({ left: direction * amount, behavior: "smooth" });
  }

  function goToPublicScreen(screen, path) {
    setSignInMenuOpen(false);
    setOpenNav(null);
    setRouteRole(null);
    setPortalScreen(screen);
    if (decodeURIComponent(window.location.pathname) !== path) {
      window.history.pushState({}, "", path);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function goToEducatorAuth(mode = "login") {
    setSignInMenuOpen(false);
    setOpenNav(null);
    setSignInRole("teacher");
    setLoginIdentifier("");
    setAuthMode(mode);
    setLoginTotpRequired(false);
    setGoogleAuthLoading(false);
    if (mode === "login") setPasswordRequestId("");
    setShowAuthPassword(false);
    goToSignInRoute("teacher");
    setPortalScreen("login");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function goToEducatorJoin() {
    goToPublicScreen("become-educator", "/become-educator");
  }

  function goToQuizPage() {
    goToPublicScreen("practice-quiz", "/practice-quiz");
  }

  function goToBookEducator() {
    goToPublicScreen("book-educator", "/book-educator");
  }

  function goToStudentJoin() {
    setSignInMenuOpen(false);
    setOpenNav(null);
    setSignInRole("student");
    setLoginIdentifier("");
    setAuthMode("login");
    setLoginTotpRequired(false);
    setGoogleAuthLoading(false);
    setPasswordRequestId("");
    setShowAuthPassword(false);
    goToSignInRoute("student");
    setPortalScreen("login");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleHeroCta(theme) {
    if (theme === "concept") {
      const target = document.getElementById("concept-presentations");
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }
    if (theme === "quiz") {
      goToQuizPage();
      return;
    }
    if (theme === "educator") {
      goToEducatorJoin();
      return;
    }
    goToBookEducator();
  }

  async function handleLogout() {
    const logoutPushSessionToken = pushSessionToken;
    const logoutUser = currentUser;
    window.sessionStorage.removeItem(PORTAL_SESSION_KEY);
    setCurrentUser(null);
    setPushSessionToken("");
    sessionPasswordRef.current = "";
    setMappedRoster([]);
    setClassPack({ month_label: "", eligible: 0, pending: 0, sessions: [] });
    setActiveMeeting(null);
    setMeetingKind("o2o");
    setMeetingTitle("");
    setMeetingStart("");
    setMeetingStudentId("");
    setMeetingTeacherId("");
    setMeetingStudentIds([]);
    setMeetingTeacherIds([]);
    setMeetingRecurrence("none");
    setMapStudentId("");
    setMapTeacherId("");
    setAssignmentMessage("Load users, then map a student with an educator.");
    setAuthMode("login");
    setLoginTotpRequired(false);
    setGoogleAuthLoading(false);
    setSecurityStatus({ loading: false, error: "", email: "", totpEnabled: false, totpAvailable: true });
    setTotpSetup(null);
    setTotpSetupCode("");
    setTotpDisableCode("");
    setSecurityMessage("");
    setLoginIdentifier("");
    setSignInMenuOpen(false);
    setAdminPassword("");
    setAdminActionMessage("Admin actions require password verification.");
    setAdminUsers([]);
    setRowResetPasswords({});
    setRowActionStatus({});
    setPortalScreen(showPortalSection ? "login" : "home");
    setShowAuthPassword(false);
    setLoginMessage("Use your username or registered phone number with password to continue.");
    setAuthMessage("Signed out successfully.");
    try {
      await unregisterCurrentDeviceForLogout({
        apiBaseUrl,
        sessionToken: logoutPushSessionToken,
        user: logoutUser
      });
    } catch (_error) {
      // Signing out must not be blocked by push cleanup.
    }
  }

  function handleSignInRole(role) {
    const profile = signInProfiles[role] || signInProfiles.student;
    setSignInMenuOpen(false);
    setLoginMessage(`${profile.label} login selected. Use your credentials to continue.`);
    goToLoginPanel(role);
  }

  function handleSignInToggle() {
    setSignInMenuOpen((open) => !open);
  }

  function renderRequestsDesk() {
    const showEducators = auditFilter === "all" || auditFilter === "educators";
    const showStudents = auditFilter === "all" || auditFilter === "students";
    const showPasswords = auditFilter === "all" || auditFilter === "passwords";
    return (
      <article className="mobile-card admin-card">
        <div className="audit-header">
          <div>
            <span className="audit-eyebrow">Supervisor review desk</span>
            <h3 className="admin-heading">New requests</h3>
            <p className="audit-intro">Review student, educator, and password requests before applying access changes.</p>
          </div>
          <span className="audit-total">{pendingEducators.length + pendingStudents.length + pendingPasswordRequests.length} open</span>
        </div>
        <div className="audit-summary-grid">
          <button className={`audit-summary audit-summary--pink${auditFilter === "educators" ? " is-selected" : ""}`} type="button" onClick={() => setAuditFilter("educators")}>
            <strong>{pendingEducators.length}</strong><span>New educators</span>
          </button>
          <button className={`audit-summary audit-summary--orange${auditFilter === "students" ? " is-selected" : ""}`} type="button" onClick={() => setAuditFilter("students")}>
            <strong>{pendingStudents.length}</strong><span>New students</span>
          </button>
          <button className={`audit-summary audit-summary--blue${auditFilter === "passwords" ? " is-selected" : ""}`} type="button" onClick={() => setAuditFilter("passwords")}>
            <strong>{pendingPasswordRequests.length}</strong><span>Password requests</span>
          </button>
        </div>
        <div className="audit-filter-row" role="tablist" aria-label="Request filters">
          {[ ["all", "All requests"], ["educators", "Educators"], ["students", "Students"], ["passwords", "Passwords"] ].map(([value, label]) => (
            <button key={value} className={`audit-filter${auditFilter === value ? " active" : ""}`} type="button" onClick={() => setAuditFilter(value)}>{label}</button>
          ))}
        </div>
        <div className="audit-request-list">
          {showEducators ? pendingEducators.map((user) => (
            <div className="audit-request audit-request--educator" key={`request-educator-${user.id}`}>
              <div className="audit-request-icon">ED</div>
              <div className="audit-request-body"><strong>{user.full_name}</strong><span>Educator account · {user.email || user.phone}</span><small>Requested {new Date(user.created_at).toLocaleString()}</small></div>
              <div className="audit-request-actions"><button className="button portal-button green" type="button" onClick={() => handleRowApproveUser(user.phone)}>Approve</button><button className="button portal-button red" type="button" onClick={() => handleRowDenyUser(user.phone)}>Decline</button></div>
            </div>
          )) : null}
          {showStudents ? pendingStudents.map((user) => (
            <div className="audit-request audit-request--student" key={`request-student-${user.id}`}>
              <div className="audit-request-icon">ST</div>
              <div className="audit-request-body"><strong>{user.full_name}</strong><span>Student account · {user.email || user.phone}</span><small>Requested {new Date(user.created_at).toLocaleString()}</small></div>
              <div className="audit-request-actions"><button className="button portal-button green" type="button" onClick={() => handleRowApproveUser(user.phone)}>Approve</button><button className="button portal-button red" type="button" onClick={() => handleRowDenyUser(user.phone)}>Decline</button></div>
            </div>
          )) : null}
          {showPasswords ? pendingPasswordRequests.map((request) => (
            <div className="audit-request" key={`request-password-${request.id}`}>
              <div className="audit-request-icon">PW</div>
              <div className="audit-request-body"><strong>{request.student_name}</strong><span>Password change · {request.student_email || request.student_phone}{request.role ? ` · ${request.role === "teacher" ? "Educator" : "Student"}` : ""} · OTP {request.delivery_status === "sent" ? "sent via email" : (request.delivery_status || "pending")}</span><small>Requested {new Date(request.created_at).toLocaleString()}{request.otp_expires_at ? ` · code expires ${new Date(request.otp_expires_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}</small></div>
              <div className="audit-request-actions"><button className="button portal-button green" type="button" onClick={() => handleReviewPasswordRequest(request.id, "approved")}>Approve</button><button className="button portal-button red" type="button" onClick={() => handleReviewPasswordRequest(request.id, "denied")}>Decline</button></div>
            </div>
          )) : null}
          {((showEducators && pendingEducators.length === 0) || !showEducators) && ((showStudents && pendingStudents.length === 0) || !showStudents) && ((showPasswords && pendingPasswordRequests.length === 0) || !showPasswords) ? <p className="audit-empty">No requests match this filter.</p> : null}
        </div>
        <button className="button portal-button blue audit-refresh" type="button" onClick={handleAdminListUsers} disabled={adminUsersLoading}>{adminUsersLoading ? "Refreshing..." : "Refresh requests"}</button>
      </article>
    );
  }

  function renderScheduleForm() {
    const baseStudentOptions = currentUserRole === "teacher" ? educatorStudents : (isAdmin ? educatorStudents : directoryStudents);
    const baseTeacherOptions = currentUserRole === "student" ? learnerTeachers : (isAdmin ? learnerTeachers : directoryTeachers);
    const selectedStudentId = Number(meetingStudentId) || 0;
    const selectedTeacherId = Number(meetingTeacherId) || 0;
    const adminPairFilter = isAdmin && meetingKind === "o2o";
    const studentOptions = adminPairFilter && selectedTeacherId
      ? baseStudentOptions.filter((person) => mappedRoster.some((item) => Number(item.teacher_id) === selectedTeacherId && Number(item.student_id) === Number(person.id)))
      : baseStudentOptions;
    const teacherOptions = adminPairFilter && selectedStudentId
      ? baseTeacherOptions.filter((person) => mappedRoster.some((item) => Number(item.student_id) === selectedStudentId && Number(item.teacher_id) === Number(person.id)))
      : baseTeacherOptions;
    const adminO2m = isAdmin && meetingKind === "o2m";
    const selectedO2mTeacherId = Number(meetingTeacherIds[0]) || 0;
    const o2mEducatorOptions = baseTeacherOptions;
    const o2mStudentOptions = currentUserRole === "teacher"
      ? studentOptions
      : adminO2m && selectedO2mTeacherId
        ? baseStudentOptions.filter((person) => mappedRoster.some((item) => Number(item.teacher_id) === selectedO2mTeacherId && Number(item.student_id) === Number(person.id)))
        : [];
    function handleO2mTeacherChange(value) {
      const numericId = Number(value) || 0;
      setMeetingTeacherIds(numericId ? [numericId] : []);
      if (!numericId) {
        setMeetingStudentIds([]);
        return;
      }
      const allowedStudentIds = new Set(baseStudentOptions.filter((person) => mappedRoster.some((item) => Number(item.teacher_id) === numericId && Number(item.student_id) === Number(person.id))).map((person) => Number(person.id)));
      setMeetingStudentIds((current) => current.filter((studentId) => allowedStudentIds.has(Number(studentId))));
    }
    function handleScheduleStudentChange(value) {
      setMeetingStudentId(value);
      if (!adminPairFilter || !value) {
        return;
      }
      const linkedTeachers = baseTeacherOptions.filter((person) => mappedRoster.some((item) => Number(item.student_id) === Number(value) && Number(item.teacher_id) === Number(person.id)));
      if (linkedTeachers.length === 1) {
        setMeetingTeacherId(String(linkedTeachers[0].id));
      } else if (!linkedTeachers.some((person) => Number(person.id) === selectedTeacherId)) {
        setMeetingTeacherId("");
      }
    }
    function handleScheduleTeacherChange(value) {
      setMeetingTeacherId(value);
      if (!adminPairFilter || !value) {
        return;
      }
      const linkedStudents = baseStudentOptions.filter((person) => mappedRoster.some((item) => Number(item.teacher_id) === Number(value) && Number(item.student_id) === Number(person.id)));
      if (linkedStudents.length === 1) {
        setMeetingStudentId(String(linkedStudents[0].id));
      } else if (!linkedStudents.some((person) => Number(person.id) === selectedStudentId)) {
        setMeetingStudentId("");
      }
    }
    const saveDisabled = currentUserRole === "student"
      ? !teacherOptions.length
      : meetingKind === "o2m"
        ? (isAdmin ? (!selectedO2mTeacherId || meetingStudentIds.length < 2) : meetingStudentIds.length < 2)
        : (isAdmin ? (!studentOptions.length || !teacherOptions.length) : !studentOptions.length);
    return (
      <form className="mobile-form schedule-form" onSubmit={handleScheduleMeeting}>
        <div className="schedule-form-grid">
          {currentUserRole !== "student" ? (
            <div className="schedule-field">
              <label htmlFor="scheduleMeetingKind">Call type</label>
              <select id="scheduleMeetingKind" value={meetingKind} onChange={(event) => setMeetingKind(event.target.value)}>
                <option value="o2o">o2o</option>
                <option value="o2m">o2m</option>
              </select>
            </div>
          ) : null}
          <div className="schedule-field">
            <label htmlFor="scheduleMeetingTitle">Title</label>
            <input id="scheduleMeetingTitle" value={meetingTitle} onChange={(event) => setMeetingTitle(event.target.value)} placeholder="Maths doubt session" />
          </div>
          <div className="schedule-field">
            <label htmlFor="scheduleMeetingStart">Start</label>
            <input id="scheduleMeetingStart" type="datetime-local" value={meetingStart} onChange={(event) => setMeetingStart(event.target.value)} required />
          </div>
          <div className="schedule-field">
            <label htmlFor="scheduleMeetingDuration">Minutes</label>
            <input id="scheduleMeetingDuration" type="number" min="15" step="15" value={meetingDuration} onChange={(event) => setMeetingDuration(event.target.value)} />
          </div>
          <div className="schedule-field">
            <label htmlFor="scheduleMeetingRecurrence">Repeat</label>
            <select id="scheduleMeetingRecurrence" value={meetingRecurrence} onChange={(event) => setMeetingRecurrence(event.target.value)}>
              <option value="none">Does not repeat</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>
          {meetingRecurrence === "weekly" ? (
            <div className="schedule-field">
              <label htmlFor="scheduleMeetingOccurrences">Occurrences</label>
              <input id="scheduleMeetingOccurrences" type="number" min="2" max="52" value={meetingOccurrences} onChange={(event) => setMeetingOccurrences(event.target.value)} />
            </div>
          ) : null}
          {currentUserRole === "student" ? (
            <div className="schedule-field">
              <label htmlFor="scheduleMeetingTeacher">Educator</label>
              <select id="scheduleMeetingTeacher" value={meetingTeacherId} onChange={(event) => setMeetingTeacherId(event.target.value)} required>
                <option value="">{teacherOptions.length ? "Select your educator" : "No educator mapped"}</option>
                {teacherOptions.map((user) => <option key={user.id} value={user.id}>{user.full_name}</option>)}
              </select>
            </div>
          ) : meetingKind === "o2o" ? (
            <>
              <div className="schedule-field">
                <label htmlFor="scheduleMeetingStudent">Student</label>
                <select id="scheduleMeetingStudent" value={meetingStudentId} onChange={(event) => handleScheduleStudentChange(event.target.value)} required>
                  <option value="">{studentOptions.length ? "Select student" : "No students available"}</option>
                  {studentOptions.map((user) => (
                    <option key={user.id} value={user.id}>{user.full_name}</option>
                  ))}
                </select>
              </div>
              {isAdmin ? (
                <>
                  <div className="schedule-field">
                    <label htmlFor="scheduleMeetingTeacher">Educator</label>
                    <select id="scheduleMeetingTeacher" value={meetingTeacherId} onChange={(event) => handleScheduleTeacherChange(event.target.value)} required={Boolean(teacherOptions.length)}>
                      <option value="">{teacherOptions.length ? "Select educator" : "No mapped educators"}</option>
                      {teacherOptions.map((user) => (
                        <option key={user.id} value={user.id}>{user.full_name}</option>
                      ))}
                    </select>
                  </div>
                  {!teacherOptions.length ? <p className="schedule-empty">No mapped educator is available for this student yet. Add the pair in Admin → Mappings first.</p> : null}
                </>
              ) : null}
            </>
          ) : (
            <>
              <p className="schedule-form-note">
                {isAdmin
                  ? "o2m classes are one educator with multiple students. Choose one educator, then select at least two students mapped to them."
                  : "o2m classes are one educator with multiple students. Select at least two of your mapped students."}
              </p>
              {isAdmin ? (
                <div className="schedule-field">
                  <label htmlFor="scheduleMeetingO2mTeacher">Educator</label>
                  <select id="scheduleMeetingO2mTeacher" value={selectedO2mTeacherId ? String(selectedO2mTeacherId) : ""} onChange={(event) => handleO2mTeacherChange(event.target.value)}>
                    <option value="">{o2mEducatorOptions.length ? "Select educator" : "No mapped educators available"}</option>
                    {o2mEducatorOptions.map((user) => (
                      <option key={user.id} value={user.id}>{user.full_name}</option>
                    ))}
                  </select>
                </div>
              ) : null}
              <fieldset className="meeting-pick">
                <legend>Students (select at least two)</legend>
                {adminO2m && !selectedO2mTeacherId ? (
                  <p>Select an educator first to see their mapped students.</p>
                ) : o2mStudentOptions.length ? o2mStudentOptions.map((user) => (
                  <label key={user.id}>
                    <input type="checkbox" checked={meetingStudentIds.includes(Number(user.id))} onChange={() => toggleMeetingPerson(meetingStudentIds, setMeetingStudentIds, user.id)} />
                    {user.full_name}
                  </label>
                )) : <p>{isAdmin ? "No mapped students are available for this educator yet." : "No mapped students are available yet."}</p>}
              </fieldset>
              {((isAdmin && selectedO2mTeacherId) || currentUserRole === "teacher") && o2mStudentOptions.length < 2 ? (
                <p className="schedule-empty">At least two mapped students are required for an o2m class. {isAdmin ? "Choose an educator with two or more mapped students." : "Ask the admin to map another student to your account."}</p>
              ) : null}
              {(isAdmin ? selectedO2mTeacherId > 0 : currentUserRole === "teacher") && o2mStudentOptions.length >= 2 ? (
                <p className="schedule-form-note schedule-form-note--selection">{meetingStudentIds.length} selected — choose at least two students for o2m.</p>
              ) : null}
            </>
          )}
          {currentUserRole === "student" && !teacherOptions.length ? (
            <p className="schedule-empty">Ask your educator to map your account before scheduling.</p>
          ) : currentUserRole !== "student" && !studentOptions.length ? (
            <p className="schedule-empty">{isAdmin ? "No mapped students are available yet. Import roster mappings or add a mapping first." : "Map a student with this educator first, then return here to set the class time."}</p>
          ) : null}
        </div>
        <button className="button portal-button blue" type="submit" disabled={saveDisabled}>Save class</button>
      </form>
    );
  }

  function renderWorkspaceV2() {
    const workspaceRole = ["student", "teacher"].includes(currentUserRole) ? currentUserRole : (activePortalRole === "teacher" ? "teacher" : "student");
    const isTeacher = workspaceRole === "teacher";
    const isPrivilegedViewer = ["admin", "supervisor"].includes(currentUserRole);
    const roleLabel = isPrivilegedViewer ? "Admin" : (isTeacher ? "Educator" : "Student");
    const firstName = String(learnerName || "there").trim().split(/\s+/)[0] || "there";
    const initials = String(learnerName || "?").trim().split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "?";
    const sessions = Array.isArray(classPack.sessions) ? classPack.sessions : [];
    const savedCalls = sessions.filter((session) => session.meeting_id);
    const pendingCount = Number(classPack.pending) || 0;
    const eligibleCount = Number(classPack.eligible) || 0;
    const mappedCount = Array.isArray(mappedRoster) ? mappedRoster.length : 0;
    const hour = new Date().getHours();
    const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    const pageTitle = portalScreen === "dashboard" ? "Classes" : portalScreen === "live" ? "Classroom" : portalScreen === "schedule" ? "Schedule" : portalScreen === "history" ? "History" : "Security";
    const navItems = [
      { id: "dashboard", label: "Classes", Icon: LayoutDashboard },
      { id: "live", label: "Classroom", Icon: Video },
      ...(canScheduleClasses ? [{ id: "schedule", label: "Schedule", Icon: CalendarPlus }] : []),
      { id: "history", label: "History", Icon: History },
      { id: "security", label: "Security", Icon: ShieldCheck },
      ...(isPrivilegedViewer ? [{ id: "admin-dashboard", label: "Admin dashboard", Icon: Settings }] : [])
    ];

    function renderV2Session(session) {
      const isInstant = Boolean(session?.instant) || /^Direct-\d+$/i.test(String(session?.room_id || ""));
      return (
        <article className="ws2-session" key={session.room_id || session.id}>
          <div className="ws2-session-date">
            <span>{isInstant ? "LIVE" : new Date(session.starts_at).toLocaleString("en-IN", { month: "short" }).toUpperCase()}</span>
            <strong>{isInstant ? "Now" : new Date(session.starts_at).getDate()}</strong>
          </div>
          <div className="ws2-session-info">
            <strong>{isStudentViewer ? educatorSubjectReference(session) : (session.subject || formatMeetingModeLabel(session.mode_label || session.kind || "o2o"))}</strong>
            <span>{isInstant ? "Instant live class" : `${formatMeetingModeLabel(session.mode_label || session.kind || "o2o")} · ${formatClassWhen(session.starts_at)} · ${session.platform}`}</span>
            <small>{isStudentViewer ? (isInstant ? "Join instant live class" : "Join scheduled class") : sessionPeopleLabel(session)}</small>
          </div>
          <div className="ws2-session-action">
            {isInstant ? (
              <button className="ws2-btn ws2-btn--primary" type="button" onClick={() => joinScheduledClass(session)}>
                {isStudentViewer ? "Join instant live class" : "Join"}
              </button>
            ) : (
              <SessionJoinControls session={session} onJoin={joinScheduledClass} joinLabel={isStudentViewer ? "Join scheduled class" : "Join"} role={currentUserRole} now={nowTick} />
            )}
          </div>
        </article>
      );
    }

    const classroomFeatureStrip = (
      <section className="ws2-card ws2-classroom-features">
        <div className="ws2-card-head">
          <div>
            <p>Inside the classroom</p>
            <h3>Built for focused live learning</h3>
          </div>
        </div>
        <div className="ws2-feature-grid">
          {[
            ["Live audio & video", "See and hear each other clearly"],
            ["Screen sharing", "Present slides, files, or a browser tab"],
            ["Shared whiteboard", "Draw, annotate, and save boards"],
            ["Chat & file sharing", "Keep questions and resources together"],
            ["Raise hand & reactions", "Let everyone take part without interrupting"],
            ["Participant panel", "See who is in the room and who is presenting"]
          ].map(([title, copy]) => (
            <div className="ws2-feature" key={title}>
              <span className="ws2-feature-dot" aria-hidden="true" />
              <div><strong>{title}</strong><small>{copy}</small></div>
            </div>
          ))}
        </div>
      </section>
    );

    function renderV2SecurityCards() {
      return (
        <>
          <article className="ws2-card ws2-security-card">
            <span className="ws2-card-icon"><ShieldCheck size={19} /></span>
            <h3>Email OTP for password changes</h3>
            {securityStatus.loading ? <p>Checking your registered email…</p> : securityStatus.error ? <p className="security-error">{securityStatus.error}</p> : securityStatus.email ? (
              <>
                <p>Verification codes are sent to <strong>{securityStatus.email}</strong> when you request a password change. No SMS charges apply.</p>
                <p className="security-note">A supervisor still approves every password change, and codes expire automatically.</p>
              </>
            ) : (
              <p>No email address is registered. Ask the administrator to add one so you can receive password-change codes.</p>
            )}
          </article>
          <article className="ws2-card ws2-security-card">
            <span className="ws2-card-icon"><Sparkles size={19} /></span>
            <h3>Google Sign-In</h3>
            <p>{googleSignInAvailable ? "Use Continue with Google on the login screen to sign in without a password. The Google email must match the email on your CrabLearn account." : "Google Sign-In is not configured yet. Firebase web settings are needed to enable it."}</p>
          </article>
          <article className="ws2-card ws2-security-card">
            <span className="ws2-card-icon"><ShieldCheck size={19} /></span>
            <h3>Authenticator app</h3>
            {securityStatus.loading ? <p>Checking authenticator status…</p> : securityStatus.error ? <p className="security-error">{securityStatus.error}</p> : totpSetup ? (
              <>
                <p>Scan this QR code with Google Authenticator, Microsoft Authenticator, or Authy, then enter the 6-digit code it shows.</p>
                <img className="totp-qr" src={totpSetup.qrDataUrl} alt="QR code to add this account to an authenticator app" />
                <details className="totp-manual">
                  <summary>Can't scan? Enter this setup key manually</summary>
                  <code>{totpSetup.secret}</code>
                </details>
                <form className="totp-form" onSubmit={handleTotpSetupConfirm}>
                  <label htmlFor="ws2TotpSetupCode">6-digit code from your app</label>
                  <input id="ws2TotpSetupCode" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" value={totpSetupCode} onChange={(event) => setTotpSetupCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required />
                  <button className="ws2-btn ws2-btn--primary" type="submit" disabled={securityBusy}>{securityBusy ? "Verifying..." : "Verify & enable"}</button>
                </form>
                <button className="ws2-btn ws2-btn--ghost" type="button" onClick={() => { setTotpSetup(null); setTotpSetupCode(""); setSecurityMessage(""); }} disabled={securityBusy}>Cancel setup</button>
              </>
            ) : securityStatus.totpEnabled ? (
              <>
                <p><strong>Enabled.</strong> Password sign-in asks for a 6-digit code from your authenticator app. Google Sign-In remains a separate login option.</p>
                <form className="totp-form" onSubmit={handleTotpDisable}>
                  <label htmlFor="ws2TotpDisableCode">Current authenticator code to turn it off</label>
                  <input id="ws2TotpDisableCode" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" value={totpDisableCode} onChange={(event) => setTotpDisableCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required />
                  <button className="ws2-btn ws2-btn--ghost" type="submit" disabled={securityBusy}>{securityBusy ? "Checking..." : "Turn off authenticator app"}</button>
                </form>
              </>
            ) : (
              <>
                <p>Use a free authenticator app for a second step at password sign-in. No SMS or email codes are needed.</p>
                {securityStatus.totpAvailable ? (
                  <button className="ws2-btn ws2-btn--primary" type="button" onClick={handleTotpSetupStart} disabled={securityBusy}>{securityBusy ? "Preparing..." : "Set up authenticator app"}</button>
                ) : (
                  <p className="security-note">Authenticator setup requires the PostgreSQL database, which is unavailable right now.</p>
                )}
              </>
            )}
            {securityMessage ? <p className="security-message" role="status">{securityMessage}</p> : null}
          </article>
        </>
      );
    }

    return (
      <section className="ws2-shell" aria-label={`${roleLabel} workspace`}>
        <aside className="ws2-sidebar">
          <button className="ws2-brand" type="button" onClick={goToHomePage}>
            <span className="ws2-brand-mark">CL</span>
            <span><strong>crablearn</strong><small>{roleLabel} workspace</small></span>
          </button>
          <nav className="ws2-nav" aria-label="Workspace navigation">
            <span className="ws2-nav-label">Workspace</span>
            {navItems.map((item) => {
              const Icon = item.Icon;
              return (
                <button key={item.id} className={`ws2-nav-item${portalScreen === item.id ? " is-active" : ""}`} type="button" onClick={() => {
                  if (item.id === "admin-dashboard") {
                    openWorkspace("admin");
                  } else {
                    navigatePortalView(item.id);
                  }
                }}>
                  <Icon size={18} aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.id === "live" && (isStudentViewer ? studentLiveRooms.length + sessions.length : sessions.length) ? <em>{isStudentViewer ? studentLiveRooms.length + sessions.length : sessions.length}</em> : null}
                </button>
              );
            })}
            <div className="ws2-nav-divider" role="separator" />
            <button className="ws2-nav-item ws2-nav-item--site" type="button" onClick={goToHomePage}>
              <Globe size={18} aria-hidden="true" />
              <span>Main website</span>
              <ArrowUpRight size={14} className="ws2-nav-external" aria-hidden="true" />
            </button>
          </nav>
          <div className="ws2-sidebar-foot">
            <div className="ws2-user-card">
              <span className="ws2-avatar" aria-hidden="true">{initials}</span>
              <div><strong>{learnerName}</strong><small>{roleLabel} · {classPack.month_label || "This month"}</small></div>
            </div>
            <button className="ws2-signout" type="button" onClick={handleLogout}><LogOut size={16} /> Sign out</button>
          </div>
        </aside>
        <div className="ws2-main">
          <header className="ws2-topbar">
            <div>
              <p className="ws2-eyebrow">{roleLabel} workspace</p>
              <h1>{pageTitle}</h1>
            </div>
            <div className="ws2-top-actions">
              {currentUser ? <PushNotificationControls apiBaseUrl={apiBaseUrl} sessionToken={pushSessionToken} currentUser={currentUser} /> : null}
              <span className="ws2-role-chip">{roleLabel} · {classPack.month_label || "This month"}</span>
            </div>
          </header>
          <div className="ws2-content">
            {portalScreen === "dashboard" ? (
              <>
                <section className="ws2-hero">
                  <div className="ws2-hero-copy">
                    <span className="ws2-hero-kicker"><Sparkles size={14} /> {greeting}, {firstName}</span>
                    <h2>{isPrivilegedViewer ? "Schedule and oversee classes." : isTeacher ? "Your classroom, ready when you are." : "Your next class starts here."}</h2>
                    <p>{isPrivilegedViewer ? "As an admin or supervisor, pick any student and educator, then set the class time. Mapped students also appear in the educator's Classroom." : isTeacher ? "Open your virtual classroom, manage today's sessions, and keep every learner moving forward." : "Join an instant live class or a scheduled class when your educator starts or plans one."}</p>
                    <div className="ws2-hero-actions">
                      <button className="ws2-btn ws2-btn--light" type="button" onClick={() => navigatePortalView("live")}><Video size={18} /> {isStudentViewer ? "Join a class" : "Open classroom"}</button>
                      {canScheduleClasses ? <button className="ws2-btn ws2-btn--outline" type="button" onClick={() => navigatePortalView("schedule")}><CalendarPlus size={18} /> Schedule a class</button> : null}
                    </div>
                  </div>
                  <div className="ws2-hero-panel">
                    <span className="ws2-live-pill"><span className="ws2-live-dot" /> Virtual classroom</span>
                    <strong>{(isStudentViewer ? studentLiveRooms.length + sessions.length : sessions.length) ? `${isStudentViewer ? studentLiveRooms.length + sessions.length : sessions.length} class${(isStudentViewer ? studentLiveRooms.length + sessions.length : sessions.length) === 1 ? "" : "es"} ready` : "No classes scheduled yet"}</strong>
                    <small>{isStudentViewer ? (studentLiveRooms.length || sessions.length ? "Join with your educator and subject when the class is ready." : "When your educator starts or schedules a class, a join option will appear here.") : (sessions.length ? "Open the classroom when it is time to join." : "Start an instant room or schedule your next class.")}</small>
                  </div>
                </section>
                <div className="ws2-stat-grid">
                  <article className="ws2-stat"><span className="ws2-stat-icon ws2-stat-icon--blue"><CalendarDays size={19} /></span><div><small>Upcoming classes</small><strong>{sessions.length}</strong></div></article>
                  <article className="ws2-stat"><span className="ws2-stat-icon ws2-stat-icon--amber"><Clock3 size={19} /></span><div><small>Pending this month</small><strong>{pendingCount}</strong></div></article>
                  <article className="ws2-stat"><span className="ws2-stat-icon ws2-stat-icon--teal"><Presentation size={19} /></span><div><small>Eligible this month</small><strong>{eligibleCount}</strong></div></article>
                  <article className="ws2-stat"><span className="ws2-stat-icon ws2-stat-icon--violet"><Users size={19} /></span><div><small>{isPrivilegedViewer ? "Total mappings" : isTeacher ? "Mapped students" : "My educators"}</small><strong>{mappedCount}</strong></div></article>
                </div>
                <div className="ws2-grid-2">
                  <section className="ws2-card ws2-card--wide">
                    <div className="ws2-card-head">
                      <div><p>{isStudentViewer ? "Classes" : "Schedule"}</p><h3>Upcoming classes</h3></div>
                      <button className="ws2-link" type="button" onClick={() => navigatePortalView("live")}>Open classroom <ArrowRight size={14} /></button>
                    </div>
                    {(isStudentViewer ? [...studentLiveRooms, ...sessions] : sessions).length ? <div className="ws2-session-list">{(isStudentViewer ? [...studentLiveRooms, ...sessions] : sessions).slice(0, 5).map(renderV2Session)}</div> : (
                      <div className="ws2-empty">
                        <span className="ws2-empty-icon"><Video size={25} /></span>
                        <h4>Your classroom is ready</h4>
                        <p>{isPrivilegedViewer ? "No classes are on the calendar yet. Schedule a class for a student and educator." : isStudentViewer ? "No class is ready to join yet. When your educator starts an instant live class or schedules a class, you will see Join with the educator and subject." : "No classes are on the calendar yet. Start a live room instantly, or schedule a class for later."}</p>
                        <div className="ws2-empty-actions">
                          {isStudentViewer ? <button className="ws2-btn ws2-btn--primary" type="button" onClick={() => navigatePortalView("live")}><PlayCircle size={17} /> Open classroom</button> : null}
                          {!isPrivilegedViewer && !isStudentViewer ? <button className="ws2-btn ws2-btn--primary" type="button" onClick={() => navigatePortalView("live")}><PlayCircle size={17} /> Start a live class</button> : null}
                          {canScheduleClasses ? <button className={`ws2-btn ${isPrivilegedViewer ? "ws2-btn--primary" : "ws2-btn--ghost"}`} type="button" onClick={() => navigatePortalView("schedule")}><CalendarPlus size={17} /> Schedule a class</button> : null}
                        </div>
                      </div>
                    )}
                  </section>
                  <section className="ws2-card">
                    <div className="ws2-card-head"><div><p>Shortcuts</p><h3>Quick actions</h3></div></div>
                    <div className="ws2-action-list">
                      <button type="button" onClick={() => navigatePortalView("live")}><span className="ws2-action-icon"><Video size={18} /></span><span><strong>{isStudentViewer ? "Join a classroom" : "Join or start a classroom"}</strong><small>{isStudentViewer ? "Instant live class or scheduled class" : "Instant room and scheduled sessions"}</small></span><ArrowRight size={16} /></button>
                      {canScheduleClasses ? <button type="button" onClick={() => navigatePortalView("schedule")}><span className="ws2-action-icon"><CalendarPlus size={18} /></span><span><strong>Schedule a class</strong><small>Pick a learner, time, and duration</small></span><ArrowRight size={16} /></button> : null}
                      <button type="button" onClick={() => navigatePortalView("history")}><span className="ws2-action-icon"><History size={18} /></span><span><strong>Class history</strong><small>Review your past sessions</small></span><ArrowRight size={16} /></button>
                      <button type="button" onClick={() => navigatePortalView("security")}><span className="ws2-action-icon"><ShieldCheck size={18} /></span><span><strong>Account security</strong><small>Email OTP, Google, authenticator</small></span><ArrowRight size={16} /></button>
                    </div>
                  </section>
                </div>
                {classroomFeatureStrip}
              </>
            ) : null}
            {portalScreen === "live" ? (
              <>
                <div className="ws2-page-head">
                  <div><p>Classroom</p><h2>{isPrivilegedViewer ? "Start a class now, or join a scheduled one." : isTeacher ? "Teach live. Keep it simple." : "Join live. Stay focused."}</h2><span>{isPrivilegedViewer ? "Start an instant room for any mapped student pair, or open a scheduled session below." : isTeacher ? "Start an instant room or join a scheduled session." : "Join an instant live class or a scheduled class. Each option shows educator - subject."}</span></div>
                  <button className="ws2-btn ws2-btn--ghost" type="button" onClick={() => navigatePortalView("dashboard")}>Back to classes</button>
                </div>
                <div className="ws2-grid-2">
                  <section className="ws2-card">
                    <div className="ws2-card-head"><div><p>Live sessions</p><h3>{isStudentViewer ? "Scheduled classes" : "Upcoming classes"}</h3></div><span className="ws2-count-pill">{sessions.length}</span></div>
                    {sessions.length ? <div className="ws2-session-list">{sessions.map(renderV2Session)}</div> : (
                      <div className="ws2-empty ws2-empty--compact"><span className="ws2-empty-icon"><Presentation size={23} /></span><h4>{isStudentViewer ? "No scheduled class to join yet" : "No classes to join yet"}</h4><p>{isStudentViewer ? "When your educator schedules a class, Join scheduled class will appear here with educator - subject." : `${pendingCount} pending of ${eligibleCount} eligible this month. Start an instant class to begin right away.`}</p></div>
                    )}
                  </section>
                  <section className="ws2-card">
                    {isStudentViewer ? (
                      <>
                        <div className="ws2-card-head"><div><p>Instant room</p><h3>Join instant live class</h3></div><span className="ws2-live-pill"><span className="ws2-live-dot" /> Instant</span></div>
                        <p className="ws2-muted">When your educator starts an instant live class, join it here. The option shows educator - subject.</p>
                        {studentLiveRooms.length ? (
                          <div className="ws2-session-list">{studentLiveRooms.map(renderV2Session)}</div>
                        ) : (
                          <div className="ws2-empty ws2-empty--compact"><span className="ws2-empty-icon"><Users size={23} /></span><h4>No instant live class yet</h4><p>Wait for your educator to start an instant live class. A Join instant live class option will appear with educator - subject.</p></div>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="ws2-card-head"><div><p>Instant room</p><h3>Start a live class now</h3></div><span className="ws2-live-pill"><span className="ws2-live-dot" /> Instant</span></div>
                        <p className="ws2-muted">{isPrivilegedViewer ? "Open a classroom immediately for any mapped student pair. You can share the room link on WhatsApp or email while you wait." : `Open a classroom immediately and wait for your ${instantCounterpartLabel}. You can share the room link on WhatsApp or email while you wait.`}</p>
                        {canStartInstantClass && instantClassOptions.length ? (
                          <>
                            {instantClassOptions.length > 1 ? (
                              <>
                                <label className="ws2-field-label" htmlFor="ws2InstantPartner">{`Choose ${instantCounterpartLabel}`}</label>
                                <select id="ws2InstantPartner" className="ws2-select" value={instantAssignmentId} onChange={(event) => setInstantAssignmentId(event.target.value)}>
                                  {instantClassOptions.map(({ assignment, counterpart }) => (
                                    <option key={assignment.id} value={assignment.id}>{`${counterpart.full_name}${counterpart.phone ? ` · ${counterpart.phone}` : ""}`}</option>
                                  ))}
                                </select>
                              </>
                            ) : (
                              <div className="ws2-partner"><span className="ws2-avatar ws2-avatar--sm">{String(instantClassOptions[0].counterpart.full_name || "?").trim().slice(0, 1).toUpperCase()}</span><div><strong>{instantClassOptions[0].counterpart.full_name}</strong><small>{instantClassOptions[0].counterpart.phone || "Ready for class"}</small></div></div>
                            )}
                            {instantClassMessage ? <p className="ws2-inline-message" role="status">{instantClassMessage}</p> : null}
                            <button className="ws2-btn ws2-btn--primary ws2-btn--wide" type="button" onClick={handleStartInstantClass}><PlayCircle size={18} /> Start instant live class</button>
                          </>
                        ) : (
                          <div className="ws2-empty ws2-empty--compact"><span className="ws2-empty-icon"><Users size={23} /></span><h4>No {instantCounterpartLabel} mapped yet</h4><p>{isPrivilegedViewer ? "Add a mapped student pair in Admin → Mappings first." : "Ask the admin to map your account, then come back to start an instant class."}</p></div>
                        )}
                        {isPrivilegedViewer ? (
                          <button className="ws2-btn ws2-btn--ghost ws2-btn--wide ws2-instant-schedule" type="button" onClick={() => navigatePortalView("schedule")}><CalendarPlus size={18} /> Schedule a class instead</button>
                        ) : null}
                      </>
                    )}
                  </section>
                </div>
                {classroomFeatureStrip}
              </>
            ) : null}
            {portalScreen === "schedule" && !isStudentViewer ? (
              <>
                <div className="ws2-page-head">
                  <div><p>Schedule</p><h2>Plan your next class</h2><span>{isPrivilegedViewer ? "Choose a student or educator first — the other list shows only mapped pairs." : "Choose who you are teaching or learning with, then pick a time that works."}</span></div>
                  <button className="ws2-btn ws2-btn--ghost" type="button" onClick={() => navigatePortalView("live")}><Video size={17} /> Go to classroom</button>
                </div>
                <div className="ws2-grid-2 ws2-schedule-grid">
                  <section className="ws2-card ws2-schedule-card">
                    <div className="ws2-card-head"><div><p>New class</p><h3>Set class details</h3></div><span className="ws2-card-icon ws2-card-icon--inline"><CalendarPlus size={18} /></span></div>
                    {isPrivilegedViewer ? <p className="ws2-muted">Admin scheduling: select a student to see only their mapped educators, or select an educator to see only their mapped students. Then set the date and time.</p> : null}
                    {meetingMessage ? <p className="ws2-inline-message" role="status">{meetingMessage}</p> : null}
                    {renderScheduleForm()}
                  </section>
                  <section className="ws2-card">
                    <div className="ws2-card-head"><div><p>Saved calls</p><h3>Scheduled sessions</h3></div><span className="ws2-count-pill">{savedCalls.length}</span></div>
                    {savedCalls.length ? (
                      <ul className="ws2-saved-list">
                        {savedCalls.map((session) => (
                          <li key={session.id}>
                            <div className="ws2-saved-icon"><Video size={17} /></div>
                            <div className="ws2-saved-copy"><strong>{isStudentViewer ? educatorSubjectReference(session) : `${formatMeetingModeLabel(session.mode_label || session.kind || "o2o")}: ${session.subject}`}</strong><span>{formatClassWhen(session.starts_at)}</span><small>{isStudentViewer ? "Join scheduled class" : sessionPeopleLabel(session)}</small></div>
                            <SessionJoinControls session={session} onJoin={joinScheduledClass} joinLabel={isStudentViewer ? "Join scheduled class" : "Join"} role={currentUserRole} now={nowTick} />
                          </li>
                        ))}
                      </ul>
                    ) : <div className="ws2-empty ws2-empty--compact"><span className="ws2-empty-icon"><CalendarDays size={23} /></span><h4>No saved calls yet</h4><p>Your scheduled classes will appear here with join controls.</p></div>}
                  </section>
                </div>
              </>
            ) : null}
            {portalScreen === "history" ? (
              <>
                <div className="ws2-page-head">
                  <div><p>History</p><h2>Past classes</h2><span>Look back at your previous sessions, month by month.</span></div>
                </div>
                <section className="ws2-card">
                  <div className="ws2-card-head">
                    <div><p>Session archive</p><h3>{historyMonth ? new Date(`${historyMonth}-01T00:00:00`).toLocaleString("en-IN", { month: "long", year: "numeric" }) : "Choose a month"}</h3></div>
                    {historyMonths.length ? (
                      <label className="ws2-inline-select" htmlFor="historyMonth">
                        <span>Month</span>
                        <select id="historyMonth" value={historyMonth} onChange={(event) => setHistoryMonth(event.target.value)}>
                          {historyMonths.map((month) => (
                            <option key={month} value={month}>{new Date(`${month}-01T00:00:00`).toLocaleString("en-IN", { month: "long", year: "numeric" })}</option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                  </div>
                  {historyMonths.length && historyMonth ? (
                    <div className="ws2-history-list">
                      {classHistory.filter((session) => session.month_key === historyMonth).map((session) => (
                        <article className="ws2-history-row" key={session.id}>
                          <span className="ws2-history-icon"><History size={18} /></span>
                          <div><strong>{isStudentViewer ? educatorSubjectReference(session) : (session.subject || formatMeetingModeLabel(session.mode_label || session.kind || "o2o"))}</strong><span>{formatMeetingModeLabel(session.mode_label || session.kind || "o2o")} · {formatClassWhen(session.starts_at)} · {session.platform}</span><small>{sessionPeopleLabel(session)}</small></div>
                        </article>
                      ))}
                    </div>
                  ) : <div className="ws2-empty ws2-empty--compact"><span className="ws2-empty-icon"><History size={23} /></span><h4>No class history yet</h4><p>Completed and past scheduled classes will be listed here.</p></div>}
                </section>
              </>
            ) : null}
            {portalScreen === "security" ? (
              <>
                <div className="ws2-page-head">
                  <div><p>Account</p><h2>Security & sign-in</h2><span>Choose how you verify your identity. All options are free.</span></div>
                </div>
                <div className="ws2-security-grid">{renderV2SecurityCards()}</div>
              </>
            ) : null}
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className={`site-shell page-fit${showPublicPage ? " page-fit--home" : " page-fit--app"}`}>
      {showGlobalHomeButton && !isEducatorWorkspace && portalScreen !== "admin-dashboard" && !showWorkspaceV2 ? (
        <button className="floating-home-button" type="button" onClick={goToHomePage}>
          Back to Home
        </button>
      ) : null}

      {!isSignedInWorkspace ? <header className="site-header" id="top">
        <div className="top-nav">
          <button className="brand-block" type="button" onClick={goToHomePage}>
            <span className="brand-word">crab</span>
            <span className="brand-word brand-word--glow">learn.in</span>
          </button>

          <nav className="main-nav">
            {showPublicPage ? (
              showEducatorJoin || showEducatorAuth || showStudentJoin || showQuizPage || showBookEducator ? (
                <button className="nav-link nav-button" type="button" onClick={goToHomePage}>Home</button>
              ) : (
                <a className="nav-link" href="#top" onClick={(event) => handleHomeHashNav(event, "top")}>Home</a>
              )
            ) : null}
            {(!currentUser || showPublicPage) ? (
              <a className="nav-link" href="#about" onClick={(event) => handleHomeHashNav(event, "about")}>About</a>
            ) : null}
            {showMarketingContent ? (
            <div className="menu-anchor">
              <button
                className="nav-link nav-button"
                type="button"
                  onClick={() => setOpenNav((v) => (v === "courses" ? null : "courses"))}
              >
                  All Courses <span className="nav-chevron" aria-hidden="true" />
              </button>
                {openNav === "courses" ? (
                <div className="mega-menu">
                  <div className="mega-menu-column">
                    {subjectGroups.map((group) => (
                      <button
                        key={group.name}
                        className={`mega-item${activeCategory === group.name ? " active" : ""}`}
                        type="button"
                        onMouseEnter={() => setActiveCategory(group.name)}
                        onFocus={() => setActiveCategory(group.name)}
                        onClick={() => setActiveCategory(group.name)}
                      >
                        <span>{group.name}</span>
                        <span>&gt;</span>
                      </button>
                    ))}
                  </div>
                  <div className="mega-menu-column detail">
                    {activeSubjects.map((subject) => (
                        <a className="subject-leaf" href="#courses" key={subject} onClick={(event) => handleHomeHashNav(event, "courses")}>{subject}</a>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
            ) : null}
            {showMarketingContent ? (
              <div className="menu-anchor">
                <button className="nav-link nav-button" type="button" onClick={() => setOpenNav((v) => (v === "syllabus" ? null : "syllabus"))}>
                  Syllabus <span className="nav-chevron" aria-hidden="true" />
                </button>
                {openNav === "syllabus" ? (
                  <div className="simple-menu">
                    {syllabusLinks.map((item) => (
                      <a key={item} href="#syllabus" onClick={(event) => handleHomeHashNav(event, "syllabus")}>{item}</a>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
            {showMarketingContent ? <a className="nav-link" href="#contact" onClick={(event) => handleHomeHashNav(event, "contact")}>Contact</a> : null}
            {showMarketingContent ? (
              <div className="menu-anchor">
                <button className="nav-link nav-button" type="button" onClick={() => setOpenNav((v) => (v === "more" ? null : "more"))}>
                  More <span className="nav-chevron" aria-hidden="true" />
                </button>
                {openNav === "more" ? (
                  <div className="simple-menu">
                    {moreLinks.map((item) => (
                      <a
                        key={item.label}
                        href={item.href}
                        onClick={(event) => {
                          if (item.label === "Become Educator") {
                            event.preventDefault();
                            goToEducatorJoin();
                            return;
                          }
                          if (item.label === "Practice Quiz") {
                            event.preventDefault();
                            goToQuizPage();
                            return;
                          }
                          if (item.label === "Book Educator") {
                            event.preventDefault();
                            goToBookEducator();
                            return;
                          }
                          handleHomeHashNav(event, item.href.replace("#", ""));
                        }}
                      >{item.label}</a>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </nav>

          <div className="nav-actions">
            {showMarketingContent ? (
              <a className="nav-search" href="#contact" aria-label="Search programs" onClick={(event) => handleHomeHashNav(event, "contact")}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
                  <path d="M20 20L16.5 16.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </a>
            ) : null}
            {currentUser && (["student", "teacher"].includes(currentUserRole) || isAdmin) && portalScreen !== "admin-dashboard" ? (
              <button
                className="home-account-chip"
                type="button"
                onClick={isAdmin ? () => returnToAdminWorkspace() : () => returnToPortal(currentUserRole)}
                title={isAdmin ? `${learnerName} — back to Admin portal` : `${learnerName} — back to ${roleLabel} portal`}
                aria-label={isAdmin ? `${learnerName}, ${roleLabel}. Back to Admin portal.` : `${learnerName}, ${roleLabel}. Back to ${roleLabel} portal.`}
              >
                <span className="home-account-avatar" aria-hidden="true">{learnerInitials}</span>
                <span className="home-account-copy">
                  <strong>{learnerName}</strong>
                  <small><span className="home-account-arrow" aria-hidden="true">←</span> {isAdmin ? "Back to Admin portal" : `Back to ${roleLabel} portal`}</small>
                </span>
              </button>
            ) : currentUser ? (
              <div className="home-account-chip home-account-chip--static" title={`${roleLabel} signed in`}>
                <span className="home-account-avatar" aria-hidden="true">{learnerInitials}</span>
                <span className="home-account-copy">
                  <strong>{learnerName}</strong>
                  <small>{roleLabel} · Signed in</small>
                </span>
              </div>
            ) : null}
            {currentUser ? <NotificationInbox subscriber={currentUser} /> : null}
            {currentUser ? (
              <PushNotificationControls
                apiBaseUrl={apiBaseUrl}
                sessionToken={pushSessionToken}
                currentUser={currentUser}
              />
            ) : null}
            {!currentUser && showPublicPage ? (
              <button className="login-register-btn" type="button" onClick={handleSignInToggle} aria-haspopup="dialog" aria-expanded={signInMenuOpen} data-testid="signin-trigger">
                Login/Register
                </button>
            ) : null}
            {currentUser ? <button className="login-register-btn" type="button" onClick={handleLogout}>Sign out</button> : null}
          </div>
        </div>

        {authMessage && portalScreen !== "admin-dashboard" && !(portalScreen === "home" && currentUser) ? (
          <div className="auth-feedback" role="status" aria-live="polite">{authMessage}</div>
        ) : null}

      </header> : null}

      {signInMenuOpen ? (
        <div className="role-modal-backdrop" onClick={() => setSignInMenuOpen(false)}>
          <div
            className="role-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="role-modal-title"
            data-testid="signin-menu"
            ref={signInMenuRef}
            onClick={(event) => event.stopPropagation()}
          >
            <button className="role-modal-close" type="button" onClick={() => setSignInMenuOpen(false)} aria-label="Close">×</button>
            <h2 id="role-modal-title">Select Your Position!</h2>
            <div className="role-modal-cards">
              <button className="role-card" type="button" onClick={() => goToEducatorAuth("login")} data-testid="signin-option-teacher">
                <RoleArtEducator />
                <span>Educator</span>
              </button>
              <button className="role-card" type="button" onClick={goToStudentJoin} data-testid="signin-option-student">
                <RoleArtStudent />
                <span>Student</span>
              </button>
              </div>
            <div className="role-modal-staff">
              <button type="button" className="signin-option" onClick={() => handleSignInRole("engineer")} data-testid="signin-option-engineer">engineer login</button>
              <button type="button" className="signin-option" onClick={() => handleSignInRole("accounts")} data-testid="signin-option-accounts">accounts login</button>
            </div>
          </div>
        </div>
      ) : null}

      {showMarketingContent ? (
        <div
          className="home-deck"
          onFocusCapture={(event) => {
            if (["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)) {
              setHomeSlidePaused(true);
            }
          }}
          onBlurCapture={(event) => {
            const next = event.relatedTarget;
            if (!next || !["INPUT", "TEXTAREA", "SELECT"].includes(next.tagName)) {
              setHomeSlidePaused(false);
            }
          }}
        >
            <section className="promo-hero" aria-label="Featured pages">
              <button className="home-slide-arrow home-slide-arrow--prev" type="button" onClick={() => goToHeroPage(homeSlide - 1)} aria-label="Previous page">‹</button>
              <button className="home-slide-arrow home-slide-arrow--next" type="button" onClick={() => goToHeroPage(homeSlide + 1)} aria-label="Next page">›</button>
              <div className="promo-viewport">
                <div className="promo-track" style={{ transform: `translateX(-${homeSlide * (100 / heroPages.length)}%)` }}>
                  {heroPages.map((page) => (
                    <article className={`promo-page promo-page--${page.theme}`} key={page.theme} aria-label={page.title}>
                      <div className="promo-visual">
                        <HeroEduScene page={page} />
                      </div>
                      <div className="promo-copy promo-copy--center">
                        <h1>{page.title}</h1>
                        <p className="promo-kicker">{page.kicker}</p>
                        <button className="promo-link" type="button" onClick={() => handleHeroCta(page.theme)}>
                          {page.linkLabel}
                        </button>
                        <button
                          className="button coral"
                          type="button"
                          onClick={() => handleHeroCta(page.theme)}
                        >
                          {page.ctaLabel}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
              <div className="promo-dots" role="tablist" aria-label="Hero pages">
                {heroPages.map((page, index) => (
                  <button
                    key={page.title}
                    className={index === homeSlide ? "active" : ""}
                    type="button"
                    role="tab"
                    aria-selected={index === homeSlide}
                    aria-label={page.title}
                    onClick={() => goToHeroPage(index)}
                  />
                ))}
              </div>
            </section>

            <ConceptPresentationDeck />

            <section className="scholar-strip" aria-label="Educators and PhD scholars">
              <div className="scholar-strip-head">
                <p className="section-kicker">Verified educators & PhD scholars</p>
                <h2>Learn from specialists who teach live worldwide.</h2>
              </div>
              <div className="scholar-marquee">
                <div className="scholar-track">
                  {heroScholars.map((scholar) => (
                    <article className="scholar-card" key={scholar.name}>
                      <img src={scholar.image} alt="" loading="lazy" />
                      <div>
                        <strong>{scholar.name}</strong>
                        <span>{scholar.title} · {scholar.zone}</span>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>

            <GlobalTimezoneBand />

            <p className="home-intro">
              Crab Learn is a global online education academy for K–12 and beyond — live 1-to-1 tutoring, 1-to-many classes, and practice pathways for learners and educators worldwide.
            </p>
            <p className="home-intro">
              From school boards to competitive tracks, verified educators deliver personalized lesson plans online or at home, so every learner can move at their own pace with real progress.
            </p>
            <p className="home-hub-line">crablearn.in — Global Online Academy for Every Learner</p>

            <section className="trust-ticker" aria-label="Trust badges">
              <div className="ticker-track">
                {[...trustBadges, ...trustBadges].map((item, index) => (
                  <span className="ticker-item" key={`${item}-${index}`}>{item}</span>
                ))}
              </div>
            </section>

            <section className="section proof-strip">
              {proofStats.map((stat) => (
                <article className="proof-card" key={stat.label}>
                  <strong>{stat.value}</strong>
                  <span>{stat.label}</span>
                </article>
              ))}
            </section>

            <section className="section split-section" id="about">
              <div>
                <p className="section-kicker">Crab Learn – Personalized Home Tutoring</p>
                <h2>The Best Platform For Students</h2>
                <p className="section-text">
                  Crab Learn is designed to support students by bringing high-quality education directly to their homes. We believe every learner deserves personalized attention, and that’s why we offer expert home tutoring tailored to each child’s pace and style.
                </p>
                <p className="section-text">
                  As the Best Platform For Students, our mission is to make learning simple, engaging, and result-oriented. Parents and learners call us the Best Learning Platform because we focus on real improvement—strong basics, better scores, and growing confidence.
                </p>
                <p className="section-kicker">Expert Home Tutors for CBSE Classes</p>
                <p className="section-text">
                  Our highly qualified Home Tutors for CBSE classes understand the curriculum well and help students stay prepared for school exams, competitive goals, and future studies. We provide flexible scheduling, one-to-one interaction, doubt-clearing sessions, and a learning plan crafted for each student’s needs.
                </p>
                <p className="section-text">
                  At Crab Learn, education isn’t just about marks—it’s about progress, curiosity, and academic success. We are here to guide students step-by-step, making sure they enjoy learning and achieve their full potential.
                </p>
              </div>
              <div className="work-card">
                <p className="section-kicker">Why Crab Learn Home Tuition Works Better</p>
                <p className="section-text">
                  Crab Learn Home tuition provides personalized learning, real-time feedback, and fewer distractions, leading to faster academic growth and confidence.
                </p>
                <ul className="work-list">
                  {workItems.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </section>

            <section className="section">
              <p className="section-kicker">Our Educational Excellence in Personalized Learning</p>
              <h2>Discover our commitment to top-notch solutions for learners and educators.</h2>
              <div className="program-grid">
                {excellenceCards.map((card) => (
                  <article className="program-card" key={card.title}>
                    <h3>{card.title}</h3>
                    <p>{card.text}</p>
                  </article>
                ))}
              </div>
            </section>

            <section className="section" id="courses">
              <p className="section-kicker">One-on-One Live Learning —</p>
              <h2>Made for Every Student</h2>
              <p className="section-text">Boost understanding, confidence, and performance with personalised 1-on-1 sessions.</p>
              <div className="focus-grid">
                {focusCards.map((card) => (
                  <article className="focus-card" key={card.title}>
                    <span className="focus-icon" aria-hidden="true">{card.icon}</span>
                    <h3>{card.title}</h3>
                    <p>{card.text}</p>
                    <a className="text-link" href="#contact" onClick={(event) => handleHomeHashNav(event, "contact")}>{card.cta}</a>
                  </article>
                ))}
              </div>
              <p className="section-kicker" style={{ marginTop: "2rem" }}>Achieve Your Goals</p>
              <h2>Book certified and selected educators with crablearn.in</h2>
              <div className="program-grid program-grid--wide">
                {programCards.map((card) => (
                  <article className="program-card" key={card.title}>
                    <p className="section-kicker">crablearn.in</p>
                    <h3>{card.title}</h3>
                    <p>{card.text}</p>
                    <a className="button ghost" href={card.href} onClick={(event) => handleHomeHashNav(event, "contact")}>{card.cta}</a>
                  </article>
                ))}
              </div>
            </section>

            <section className="section join-band">
              <div>
                <p className="section-kicker">Join Us As</p>
                <h2>Book Educator or Become Educator</h2>
              </div>
              <div className="hero-actions">
                <a className="button coral" href="#book-educator" onClick={(event) => handleHomeHashNav(event, "book-educator")}>Book Educator</a>
                <button className="button solid" type="button" onClick={goToEducatorJoin}>Become Educator</button>
              </div>
            </section>

            <section id="featured" aria-label="Featured">
              <section className="section">
                <p className="section-kicker">Featured Crab Learn Courses</p>
                <h2>Learn Anywhere. Master Your Concepts. Track Your Progress.</h2>
                <div className="focus-grid focus-grid-3">
                  {featuredCourseCards.map((card) => (
                    <article className="focus-card" key={card.title}>
                      <h3>{card.title}</h3>
                      <p>{card.text}</p>
                    </article>
                  ))}
                </div>
              </section>
              <section className="section">
                <p className="section-kicker">Crab Learn Online Quiz</p>
                <h2>Ace the Quiz: Test Your Knowledge Online!</h2>
                <ul className="work-list">
                  {quizPoints.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <button className="button coral" type="button" onClick={goToQuizPage}>Online Quiz</button>
              </section>
              <section className="section">
                <p className="section-kicker">Instant Learning Resources</p>
                <h2>Download the Crab Learn app now</h2>
                <p className="section-text">Get the Crab Learn App Now</p>
                <div className="store-row">
                  <span className="store-badge">GET IT ON Google Play</span>
                  <span className="store-badge">GET IT ON App Store</span>
                </div>
                <div className="focus-grid">
                  {trendCards.map((card) => (
                    <article className="focus-card" key={card.title}>
                      <h3>{card.title}</h3>
                      <p>{card.text}</p>
                    </article>
                  ))}
                </div>
              </section>
            </section>

            <section className="section" id="syllabus" aria-label="Syllabus and study material">
              <p className="section-kicker">Study material</p>
              <h2>Syllabus, sample papers, formulas, and state boards</h2>
              <div className="resource-grid">
                <div>
                  <p className="section-kicker">Syllabus</p>
                  {cbseClasses.map((item) => (
                    <span className="resource-item" key={`page-syl-${item}`}>{item}</span>
                  ))}
                </div>
                <div>
                  <p className="section-kicker">CBSE Sample Papers</p>
                  {cbseSamplePapers.map((item) => (
                    <span className="resource-item" key={item}>{item}</span>
                  ))}
                  <p className="section-kicker">ICSE Sample Papers</p>
                  {icseSamplePapers.map((item) => (
                    <span className="resource-item" key={item}>{item}</span>
                  ))}
                </div>
                <div>
                  <p className="section-kicker">Formula</p>
                  {mathsFormulas.map((item) => (
                    <span className="resource-item" key={item}>{item}</span>
                  ))}
                  <p className="section-kicker">Study material</p>
                  {studyMaterial.map((item) => (
                    <span className="resource-item" key={item}>{item}</span>
                  ))}
                </div>
                <div>
                  <p className="section-kicker">Previous Year Question Papers</p>
                  {previousYearPapers.map((item) => (
                    <span className="resource-item" key={item}>{item}</span>
                  ))}
                  <p className="section-kicker">Courses</p>
                  {coursePacks.map((item) => (
                    <span className="resource-item" key={`page-${item}`}>{item}</span>
                  ))}
                </div>
                <div>
                  <p className="section-kicker">State Board</p>
                  {stateBoards.map((item) => (
                    <span className="resource-item" key={item}>{item}</span>
                  ))}
                </div>
                <div>
                  <p className="section-kicker">Exam Preparation For Class 12</p>
                  {class12Subjects.map((item) => (
                    <span className="resource-item" key={`page-c12-${item}`}>{item}</span>
                  ))}
                  <p className="section-kicker">Exam Preparation For Class 11</p>
                  {class11Subjects.map((item) => (
                    <span className="resource-item" key={`page-c11-${item}`}>{item}</span>
                  ))}
                  <p className="section-kicker">Exam Preparation For Class 10</p>
                  {class10Subjects.map((item) => (
                    <span className="resource-item" key={`page-c10-${item}`}>{item}</span>
                  ))}
                </div>
              </div>
            </section>

            <section id="workflow" aria-label="How it works">
            <section className="section">
              <p className="section-kicker">Discover the Crab Learn advantage</p>
              <h2>Learning has never been this easy!</h2>
              <div className="focus-grid focus-grid-3">
                {advantages.map((card) => (
                  <article className="focus-card" key={card.title}>
                    <h3>{card.title}</h3>
                    <p>{card.text}</p>
                  </article>
                ))}
              </div>
              <div className="how-grid" style={{ marginTop: "1.4rem" }}>
                {easySteps.map((step) => (
                  <article className="how-card" key={step.title}>
                    <h3>{step.title}</h3>
                    <p>{step.text}</p>
                  </article>
                ))}
              </div>
            </section>

            <section className="section">
              <p className="section-kicker">How Crab Learn Work ?</p>
              <h2>From matching an educator to celebrating milestones.</h2>
              <div className="how-grid">
                {howSteps.map((step) => (
                  <article className="how-card" key={step.n}>
                    <span className="how-n">{step.n}</span>
                    <h3>{step.title}</h3>
                    <p>{step.text}</p>
                  </article>
                ))}
              </div>
            </section>
            </section>

            <section id="benefits" aria-label="Benefits">
            <section className="section">
              <p className="section-kicker">Benefits at a glance</p>
              <h2>All that crablearn.in can help you with.</h2>
              <div className="focus-grid">
                {benefits.map((card) => (
                  <article className="focus-card" key={card.title}>
                    <h3>{card.title}</h3>
                    <p>{card.text}</p>
                  </article>
                ))}
              </div>
              <article className="program-card guarantee-card">
                <h3>Money-back guaranteed</h3>
                <p>Our money-back guarantee eliminates any risk of starting with Crab Learn. If you are not satisfied after the first tutorial, we will provide you with a full refund.</p>
              </article>
              <p className="section-kicker" style={{ marginTop: "0.6rem" }}>Featured In</p>
              <div className="trust-ticker" aria-label="Featured in">
                <div className="ticker-track">
                  {[...featuredIn, ...featuredIn].map((item, index) => (
                    <span className="ticker-item" key={`${item}-${index}`}>{item}</span>
                  ))}
                </div>
              </div>
            </section>

            <section className="section faq-section">
              <p className="section-kicker">Frequently Asked Questions</p>
              <h2>Questions families ask before booking.</h2>
              <div className="faq-list">
                {faqs.map((item) => (
                  <details className="faq-item" key={item.q}>
                    <summary>{item.q}</summary>
                    <p>{item.a}</p>
                  </details>
                ))}
              </div>
            </section>
            </section>

        <section className="section contact-section" id="contact">
          <div>
            <p className="section-kicker">Book an Educator</p>
            <h2>Tell us the class, board, and whether you prefer home tuition or live online.</h2>
            <p className="section-text">Crab Learn revolutionizes the way students access education by bringing qualified educators directly to their homes with just one click.</p>
            <p className="callback-message">{callbackMessage}</p>
          </div>

          <CallbackForm includeEducatorProgram onSubmit={handleCallbackSubmit} />
        </section>
          <footer className="site-footer">
            <div>
              <strong>crablearn.in</strong>
              <p>© Copyright crablearn.in 2026. All Rights Reserved.</p>
            </div>
            <div>
              <button type="button" onClick={goToBookEducator}>Book educator</button>
              <button type="button" onClick={goToEducatorJoin}>Become educator</button>
              <span>Privacy Policy</span>
              <span>Terms of Use</span>
            </div>
          </footer>
        </div>
      ) : null}

      {showEducatorJoin ? (
        <div className="home-deck educator-page">
          <section className="book-hero">
            <div className="promo-visual" aria-hidden="true">
              <div className="promo-blob">
                <span className="promo-chip">Teach</span>
                <span className="promo-chip">Home</span>
                <span className="promo-chip">Online</span>
                <span className="promo-chip">Earn</span>
              </div>
            </div>
            <div className="promo-copy promo-copy--center">
              <h1>Become an Educator</h1>
              <p className="promo-kicker">Share knowledge with students at home or live 1-on-1.</p>
              <p className="promo-link">Join Crab Learn</p>
              <button className="button coral" type="button" onClick={() => goToEducatorAuth("register")}>Become Educator</button>
            </div>
          </section>

          <section className="section educator-steps">
            <h2>Follow These Simple Steps</h2>
            <div className="step-grid">
              {educatorSteps.map((step) => (
                <article className="step-card" key={step.n}>
                  <span className="step-icon" aria-hidden="true">{step.icon}</span>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="section educator-why">
            <h2>Why Choose Crab Learn?</h2>
            <p className="section-text educator-why-intro">
              At Crab Learn, we’re committed to empowering educators by providing unparalleled flexibility and tools to grow their teaching career.
            </p>
            <div className="why-carousel">
              <button className="why-arrow why-arrow--prev" type="button" onClick={() => shiftEducatorWhy(-1)} aria-label="Previous">‹</button>
              <div className="why-viewport" ref={whyViewportRef}>
                {educatorWhyCards.map((card) => (
                  <article className="why-card" key={card.title}>
                    <span className="why-icon" aria-hidden="true">{card.icon}</span>
                    <h3>{card.title}</h3>
                    <p>{card.text}</p>
                  </article>
                ))}
              </div>
              <button className="why-arrow why-arrow--next" type="button" onClick={() => shiftEducatorWhy(1)} aria-label="Next">›</button>
            </div>
          </section>

          <section className="section">
            <p className="section-kicker">How Crab Learn Works for Tutors</p>
            <h2>Home tutoring jobs with flexible opportunities</h2>
            <p className="section-text">
              Crab Learn is a leading platform that connects home tutors with students and parents across cities. We provide home tutoring jobs with flexible job opportunities tailored to their expertise and preferences. Our platform empowers educators to shape their careers while making a meaningful impact on students' learning journeys. Join Crab Learn to discover rewarding teaching jobs and unlock your full potential as an academic instructor.
            </p>
          </section>

          <section className="section">
            <p className="section-kicker">Benefits of Becoming a Crab Learn Tutor</p>
            <h2>Join a community of experienced and professional tutors</h2>
            <ul className="work-list">
              {educatorJobBenefits.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="section-kicker" style={{ marginTop: "1.4rem" }}>crablearn.in</p>
            <h2>Download the tutors app now</h2>
            <div className="store-row">
              <span className="store-badge">GET IT ON Google Play</span>
              <span className="store-badge">GET IT ON App Store</span>
            </div>
            <button className="button coral" type="button" onClick={() => goToEducatorAuth("register")}>Start Now</button>
          </section>
        </div>
      ) : null}

      {showEducatorAuth ? (
        <div className="home-deck educator-auth-page">
          <section className="edu-auth-shell">
            <div className="edu-auth-info">
              <h1>Join Crab Learn</h1>
              <p>Empower students with your expertise.</p>
              <ul>
                {educatorAuthPoints.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div className="edu-auth-form">
              {authMode === "change-password" ? (
                <>
                  <h2>Change educator password</h2>
                  <p className="edu-legal">{passwordRequestId ? "Enter the 6-digit code sent by email to your registered email address. A supervisor must approve the request before the password is changed." : "Choose a new password, then verify your registered email. A supervisor must approve the request before it is applied."}</p>
                  <form className="edu-underline-form" onSubmit={handleChangePassword}>
                    <CountryPhoneField id="educatorChangeId" name="identifier" label="Username or phone" defaultValue={loginIdentifier} placeholder="Mobile number or username" />
                    {passwordRequestId ? <><label htmlFor="educatorCurrentPassword">One-time password<span>*</span></label><input id="educatorCurrentPassword" name="otp" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6-digit email code" required /></> : null}
                    <label htmlFor="educatorNewPassword">New password<span>*</span></label>
                    <input id="educatorNewPassword" name="newPassword" type="password" minLength="6" required />
                    <button className="button coral student-login-btn" type="submit">{passwordRequestId ? "Update password" : "Send OTP"}</button>
                  </form>
                  {passwordRequestId ? (
                    <p className="student-switch">
                      <button type="button" className="edu-link" onClick={handleResendPasswordOtp} disabled={passwordOtpResending}>{passwordOtpResending ? "Sending a new code..." : "Resend OTP"}</button>
                    </p>
                  ) : null}
                  <p className="student-switch"><button type="button" onClick={() => { setPasswordOtpResending(false); setAuthMode("login"); }}>Back to log in</button></p>
                </>
              ) : authMode === "login" ? (
                <>
                  <h2>Log in as an Educator</h2>
                  {googleSignInAvailable ? (
                    <>
                      <button
                        className="edu-google-btn"
                        type="button"
                        onClick={handleGoogleSignIn}
                        disabled={googleAuthLoading}
                      >
                        {googleAuthLoading ? "Connecting to Google..." : "Continue with Google"}
                      </button>
                      <p className="edu-or">or</p>
                    </>
                  ) : null}
                  <form className="edu-underline-form" onSubmit={handleLoginSubmit}>
                    <CountryPhoneField id="educatorAuthId" name="phone" label="Username or phone" value={loginIdentifier} onChange={(event) => setLoginIdentifier(event.target.value)} placeholder="Email, username, or phone" />
                    <label htmlFor="educatorAuthPassword">Password<span>*</span></label>
                    <div className="edu-password-row">
                      <input
                        id="educatorAuthPassword"
                        name="password"
                        type={showAuthPassword ? "text" : "password"}
                        placeholder="Your password"
                        required
                      />
                      <button className="edu-eye" type="button" onClick={() => setShowAuthPassword((open) => !open)} aria-label="Show password">
                        {showAuthPassword ? "Hide" : "Show"}
                      </button>
                    </div>
                    {loginTotpRequired ? (
                      <>
                        <label htmlFor="educatorLoginTotp">Authenticator code<span>*</span></label>
                        <input id="educatorLoginTotp" name="totpCode" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6-digit code from your app" required />
                      </>
                    ) : null}
                    <label className="edu-remember">
                      <input type="checkbox" name="rememberMe" />
                      Remember me
                    </label>
                    <button className="button coral student-login-btn" type="submit">Log in</button>
                  </form>
                  <p className="edu-legal">By clicking Continue or Sign up, you agree to Crab Learn Terms of Use and Privacy Policy.</p>
                  <button className="edu-link" type="button" onClick={() => { setPasswordRequestId(""); setAuthMode("change-password"); }}>Forgot Password?</button>
                  <button className="edu-link" type="button" onClick={() => { setPasswordRequestId(""); setAuthMode("change-password"); }}>Change password</button>
                  <p className="student-switch">Don't have an account? <button type="button" onClick={() => setAuthMode("register")}>Sign up</button></p>
                </>
              ) : (
                <>
                  <h2>Sign up as an Educator</h2>
                  {googleSignInAvailable ? (
                    <>
                      <button className="edu-google-btn" type="button" onClick={handleGoogleSignIn} disabled={googleAuthLoading}>
                        {googleAuthLoading ? "Connecting to Google..." : "Continue with Google"}
                      </button>
                      <p className="edu-or">or</p>
                    </>
                  ) : null}
                  <RegistrationFields prefix="educator" variant="full" role="teacher" onSubmit={handleRegisterSubmit} />
                  <p className="edu-legal">By clicking Continue or Sign up, you agree to Crab Learn Terms of Use and Privacy Policy.</p>
                  <p className="student-switch">Already have an account? <button type="button" onClick={() => setAuthMode("login")}>Log in</button></p>
                </>
              )}
              {loginMessage ? <p className="student-join-note">{loginMessage}</p> : null}
              {authMessage ? <p className="student-join-note">{authMessage}</p> : null}
            </div>
          </section>
        </div>
      ) : null}

      {showQuizPage ? (
        <div className="home-deck quiz-page">
          <section className="book-hero">
            <div className="promo-visual" aria-hidden="true">
              <div className="promo-blob">
                <span className="promo-chip">CBSE</span>
                <span className="promo-chip">Quiz</span>
                <span className="promo-chip">Fun</span>
                <span className="promo-chip">Boards</span>
              </div>
            </div>
            <div className="promo-copy promo-copy--center">
              <h1>Ready to Test Your Brain?</h1>
              <p className="promo-kicker">Master Every CBSE Subject with Fun Quizzes!</p>
              <p className="promo-link">Start Your Quiz Now</p>
              <button className="button coral" type="button" onClick={goToStudentJoin}>Start Quiz</button>
            </div>
          </section>
          <section className="section">
            <p className="section-kicker">Crab Learn Online Quiz</p>
            <h2>Ace the Quiz: Test Your Knowledge Online!</h2>
            <ul className="work-list">
              {quizPoints.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="section-kicker" style={{ marginTop: "1.2rem" }}>Practice Quiz</p>
            <div className="resource-grid">
              {cbseClasses.map((item) => (
                <span className="resource-item" key={`quiz-page-${item}`}>{item.replace("CBSE Class - ", "CBSE Class-")} Quiz</span>
              ))}
            </div>
          </section>
        </div>
      ) : null}

      {showBookEducator ? (
        <div className="home-deck book-page">
          <section className="book-hero">
            <div className="promo-visual" aria-hidden="true">
              <div className="promo-blob">
                <span className="promo-chip">1:1</span>
                <span className="promo-chip">CBSE</span>
                <span className="promo-chip">ICSE</span>
                <span className="promo-chip">Boards</span>
              </div>
            </div>
            <div className="promo-copy promo-copy--center">
              <h1>Educators on Call</h1>
              <p className="promo-kicker">Are you looking for an educator? Find educators on demand.</p>
              <p className="promo-link">Book Your Educator Now</p>
              <a className="button coral" href="#book-form">Book Educator</a>
            </div>
          </section>
          <section className="section contact-section" id="book-form">
            <div>
              <p className="section-kicker">Book an Educator</p>
              <h2>Find your perfect tutor today.</h2>
              <p className="section-text">Expert guidance tailored to your learning needs — verified educators, 1-on-1 sessions, and a money-back guarantee after the first tutorial.</p>
              <p className="callback-message">{callbackMessage}</p>
            </div>
            <CallbackForm idPrefix="book" onSubmit={handleCallbackSubmit} />
          </section>
        </div>
      ) : null}

      {showStudentJoin ? (
        <div className="home-deck educator-auth-page student-page">
          <section className="edu-auth-shell">
            <div className="edu-auth-info">
              <h1>Join Crab Learn</h1>
              <p>You are one step away from a world-class 1-on-1 learning experience.</p>
              <ul>
                {studentJoinPoints.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div className="edu-auth-form">
              {authMode === "change-password" ? (
                <>
                  <h2>Change student password</h2>
                  <p className="edu-legal">{passwordRequestId ? "Enter the 6-digit code sent by email to your registered email address. A supervisor must approve the request before the password is changed." : "Choose a new password, then verify your registered email. A supervisor must approve the request before it is applied."}</p>
                  <form className="edu-underline-form" onSubmit={handleChangePassword}>
                    <CountryPhoneField id="studentChangeId" name="identifier" label="Username or phone" defaultValue={loginIdentifier} placeholder="Mobile number or username" />
                    {passwordRequestId ? <><label htmlFor="studentCurrentPassword">One-time password<span>*</span></label><input id="studentCurrentPassword" name="otp" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6-digit email code" required /></> : null}
                    <label htmlFor="studentNewPassword">New password<span>*</span></label>
                    <input id="studentNewPassword" name="newPassword" type="password" minLength="6" required />
                    <button className="button coral student-login-btn" type="submit">{passwordRequestId ? "Update password" : "Send OTP"}</button>
                  </form>
                  {passwordRequestId ? (
                    <p className="student-switch">
                      <button type="button" className="edu-link" onClick={handleResendPasswordOtp} disabled={passwordOtpResending}>{passwordOtpResending ? "Sending a new code..." : "Resend OTP"}</button>
                    </p>
                  ) : null}
                  <p className="student-switch"><button type="button" onClick={() => { setPasswordOtpResending(false); setAuthMode("login"); }}>Back to log in</button></p>
                </>
              ) : authMode === "login" ? (
                <>
                  <h2>Log in as a Student</h2>
                  {googleSignInAvailable ? (
                    <>
                      <button
                        className="edu-google-btn"
                        type="button"
                        onClick={handleGoogleSignIn}
                        disabled={googleAuthLoading}
                      >
                        {googleAuthLoading ? "Connecting to Google..." : "Continue with Google"}
                      </button>
                      <p className="edu-or">or</p>
                    </>
                  ) : null}
                  <form className="edu-underline-form" onSubmit={handleLoginSubmit}>
                    <CountryPhoneField id="studentAuthId" name="phone" label="Username or phone" value={loginIdentifier} onChange={(event) => setLoginIdentifier(event.target.value)} placeholder="Email, username, or phone" />
                    <label htmlFor="studentAuthPassword">Password<span>*</span></label>
                    <div className="edu-password-row">
                      <input
                        id="studentAuthPassword"
                        name="password"
                        type={showAuthPassword ? "text" : "password"}
                        placeholder="Your password"
                        required
                      />
                      <button className="edu-eye" type="button" onClick={() => setShowAuthPassword((open) => !open)} aria-label="Show password">
                        {showAuthPassword ? "Hide" : "Show"}
                      </button>
                    </div>
                    {loginTotpRequired ? (
                      <>
                        <label htmlFor="studentLoginTotp">Authenticator code<span>*</span></label>
                        <input id="studentLoginTotp" name="totpCode" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6-digit code from your app" required />
                      </>
                    ) : null}
                    <label className="edu-remember">
                      <input type="checkbox" name="rememberMe" />
                      Remember me
                    </label>
                    <button className="button coral student-login-btn" type="submit">Log in</button>
                  </form>
                  <p className="edu-legal">By clicking Continue or Sign up, you agree to Crab Learn Terms of Use and Privacy Policy.</p>
                  <button className="edu-link" type="button" onClick={() => { setPasswordRequestId(""); setAuthMode("change-password"); }}>Forgot Password?</button>
                  <button className="edu-link" type="button" onClick={() => { setPasswordRequestId(""); setAuthMode("change-password"); }}>Change password</button>
                  <p className="student-switch">Don't have an account? <button type="button" onClick={() => setAuthMode("register")}>Sign up</button></p>
                </>
              ) : (
                <>
                  <h2>Sign up as a Student</h2>
                  {googleSignInAvailable ? (
                    <>
                      <button className="edu-google-btn" type="button" onClick={handleGoogleSignIn} disabled={googleAuthLoading}>
                        {googleAuthLoading ? "Connecting to Google..." : "Continue with Google"}
                      </button>
                      <p className="edu-or">or</p>
                    </>
                  ) : null}
                  <RegistrationFields prefix="student" variant="full" role="student" onSubmit={handleRegisterSubmit} />
                  <p className="edu-legal">By clicking Continue or Sign up, you agree to Crab Learn Terms of Use and Privacy Policy.</p>
                  <p className="student-switch">Already have an account? <button type="button" onClick={() => setAuthMode("login")}>Log in</button></p>
                </>
              )}
              {loginMessage ? <p className="student-join-note">{loginMessage}</p> : null}
              {authMessage ? <p className="student-join-note">{authMessage}</p> : null}
            </div>
          </section>

          <section className="section student-tutors">
            <h2>Find Expert Tutors for Academic Excellence</h2>
            <p className="section-text">
              Crab Learn helps students improve grades and find tutors for Maths, Science, Coding, boards, and competitive exams through personalized 1-on-1 sessions.
            </p>
            <h3>Experienced Tutors for Personalized Learning</h3>
            <p className="section-text">Find the right tutor in minutes and start learning at your pace.</p>
            <div className="student-tutor-grid">
              {studentTutorCards.map((card) => (
                <article className="student-tutor-card" key={card.title}>
                  <span className="student-icon" aria-hidden="true">{card.icon}</span>
                  <h3>{card.title}</h3>
                  <p>{card.text}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="section student-advantage">
            <h2>The One-To-One Advantage</h2>
            <p className="section-text">Join hand-picked tutors for focused, student-centric learning.</p>
            <div className="advantage-grid">
              {studentAdvantages.map((item) => (
                <article className="advantage-chip" key={item.title}>
                  <span className="student-icon" aria-hidden="true">{item.icon}</span>
                  <h3>{item.title}</h3>
                </article>
              ))}
            </div>
          </section>
        </div>
        ) : null}

      <main>
        {activeMeeting ? (
          <section className="meet-room meet-room--overlay">
            <ErrorBoundary onReset={leaveMeeting}>
              <div className={`meet-focus${normalizeMeetingKind(activeMeeting.kind) === "o2m" ? " meet-focus--group" : ""}`}>
                {usesLargeJunnuRoom ? (
                  <Suspense
                    fallback={(
                      <div className="junnu-stage junnu-stage--teams junnu-stage--ocean junnu-large-room">
                        <div className="junnu-large-room__frame junnu-large-room__frame--loading" role="status">
                          <strong>Preparing large class room…</strong>
                        </div>
                      </div>
                    )}
                  >
                    <JunnuLargeRoom {...junnuRoomProps} />
                  </Suspense>
                ) : (
                  <JunnuRoom {...junnuRoomProps} />
                )}
              </div>
            </ErrorBoundary>
          </section>
        ) : (
          <>
        {showPrivilegedWorkspaceTabs && portalScreen !== "admin-dashboard" && !showWorkspaceV2 ? (
          <div className="workspace-switcher" role="navigation" aria-label="Supervisor workspaces">
            <button className={`portal-tab${activePortalRole === "student" && portalScreen !== "admin-dashboard" ? " active" : ""}`} type="button" onClick={() => openWorkspace("student")}>Student</button>
            <button className={`portal-tab${activePortalRole === "teacher" && portalScreen !== "admin-dashboard" ? " active" : ""}`} type="button" onClick={() => openWorkspace("teacher")}>Educator</button>
            <button className={`portal-tab${isAccountsPortal ? " active" : ""}`} type="button" onClick={() => openWorkspace("accounts")}>Accounts</button>
            <button className={`portal-tab${portalScreen === "requests" ? " active" : ""}`} type="button" onClick={() => openWorkspace("requests")}>Requests</button>
            <button className={`portal-tab${portalScreen === "admin-dashboard" ? " active" : ""}`} type="button" onClick={() => openWorkspace("admin")}>Admin</button>
          </div>
        ) : null}
        {!showWorkspaceV2 && portalScreen === "schedule" && currentUser && canScheduleClasses ? (
          <section className="schedule-desk">
            <div className="meet-room-bar">
              <div>
                <p className="section-kicker">Schedule</p>
                <h3>Set a Junnu class</h3>
                <p>Pick the student, start time, and length. The class then appears on Classes and Join.</p>
              </div>
              <button className="button portal-button" type="button" onClick={() => navigatePortalView("dashboard")}>Back to classes</button>
            </div>
            <article className="mobile-card class-card schedule-card">
              <p>{meetingMessage}</p>
              {renderScheduleForm()}
            </article>
            {(classPack.sessions || []).filter((item) => item.meeting_id).length ? (
              <article className="mobile-card class-card">
                <h4>Saved calls</h4>
                <ul className="roster-list">
                  {classPack.sessions.filter((item) => item.meeting_id).map((item) => (
                    <li key={item.id}>
                      <strong>{formatMeetingModeLabel(item.mode_label || item.kind || "o2o")}: {item.subject}</strong>
                      <span>{formatClassWhen(item.starts_at)}</span>
                      <span>{sessionPeopleLabel(item)}</span>
                      <SessionJoinControls session={item} onJoin={joinScheduledClass} role={currentUserRole} now={nowTick} />
                    </li>
                  ))}
                </ul>
              </article>
            ) : null}
          </section>
        ) : showWorkspaceV2 ? (
          renderWorkspaceV2()
        ) : showPortalPreviewSection ? (
        <section className={`section portal-section${isStudentLoginView ? " student-portal-section" : ""}${isAccountsPortal && portalScreen === "login" ? " accounts-login-section" : ""}${(activePortalRole === "teacher" && portalScreen === "login") || isPrivilegedLoginView ? " educator-portal-section" : ""}${isPrivilegedLoginView ? ` privileged-portal-section privileged-portal-section--${activePortalRole}` : ""}${activePortalRole === "teacher" && isStudentWorkspaceView ? " educator-workspace-section" : ""}${isStudentWorkspaceView ? " student-workspace-section" : ""}${portalScreen === "admin-dashboard" ? " admin-portal-section" : ""}${isPortalLoginView ? " portal-login-section" : ""}`} id="portal">
          {isEducatorWorkspace || (isStudentWorkspaceView && activePortalRole === "student") ? (
            <div className="educator-workspace-toolbar">
              <button className="educator-workspace-brand" type="button" onClick={goToHomePage}>crablearn.in</button>
              <div className="educator-workspace-actions">
                {currentUser ? (
                  <PushNotificationControls
                    apiBaseUrl={apiBaseUrl}
                    sessionToken={pushSessionToken}
                    currentUser={currentUser}
                  />
                ) : null}
                <div className="educator-workspace-account">
                  <strong>{learnerName}</strong>
                  <span>{roleLabel} workspace</span>
                  <button type="button" onClick={handleLogout}>Sign out</button>
                </div>
              </div>
            </div>
          ) : null}
          <div className={`section-heading-row${isStudentWorkspaceView ? " student-workspace-heading-row" : ""}`}>
            <div>
              <p className="section-kicker">{portalPreviewLabel}</p>
              <h2>{portalScreenTitle}</h2>
            </div>
            <div className="portal-tabs">
              {!currentUser && !isAccountsPortal ? (
              <button className={`portal-tab${portalScreen === "login" ? " active" : ""}`} type="button" onClick={() => setPortalScreen("login")}>Login</button>
              ) : null}
              {isAccountsPortal && currentUser && canAccessAccountsPage ? (
                <button className={`portal-tab${portalScreen === "accounts-dashboard" ? " active" : ""}`} type="button" onClick={() => setPortalScreen("accounts-dashboard")}>Accounts</button>
              ) : null}
              {showStudentPortalTabs && portalScreen !== "admin-dashboard" ? (
                <>
                  <button className={`portal-tab${portalScreen === "dashboard" ? " active" : ""}`} type="button" onClick={() => navigatePortalView("dashboard")}>Classes</button>
                  <button className={`portal-tab${portalScreen === "live" ? " active" : ""}`} type="button" onClick={() => navigatePortalView("live")}>Join</button>
                  {canScheduleClasses ? (
                    <button className={`portal-tab${portalScreen === "schedule" ? " active" : ""}`} type="button" onClick={() => navigatePortalView("schedule")}>Schedule</button>
                  ) : null}
                  <button className={`portal-tab${portalScreen === "history" ? " active" : ""}`} type="button" onClick={() => navigatePortalView("history")}>History</button>
                  {["student", "teacher"].includes(String(currentUser?.role || "").toLowerCase()) ? (
                    <button className={`portal-tab${portalScreen === "security" ? " active" : ""}`} type="button" onClick={() => navigatePortalView("security")}>Security</button>
                  ) : null}
                </>
              ) : null}
            </div>
          </div>

          <div className={`portal-layout${isStudentLoginView ? " student-login-layout" : ""}${isStudentWorkspaceView ? " student-workspace-layout" : ""}${showStudentSupportContent ? "" : " portal-layout--single"}`}>
            <div className={`portal-phone${isStudentLoginView ? " student-login-phone" : ""}${isStudentWorkspaceView ? " student-workspace-phone" : ""}${portalScreen === "admin-dashboard" ? " admin-workspace-phone" : ""}`}>
              <div className="phone-browser">{isAccountsPortal ? "crablearn.app/accounts" : "crablearn.app"}</div>

              {accountsAccessDenied ? (
                <section className="mobile-screen">
                  <article className="mobile-card">
                    <h3>Accounts access denied</h3>
                    <p>Student and educator accounts cannot open the accounts workspace. Sign in as supervisor to review fees, payouts, and reports.</p>
                  </article>
                </section>
              ) : null}

              {portalScreen === "login" && !accountsAccessDenied ? (
                <section className="mobile-screen">
                  <div className="portal-brand-row">
                    <div className="portal-logo">CL</div>
                    <div>
                      <div className="portal-title">crablearn</div>
                      <div className="portal-subtitle">{portalLoginLabel}</div>
                    </div>
                  </div>
                  {!isAccountsPortal ? (
                  <div className="login-card login-summary-card" data-testid="auth-login-card">
                      <div className="badge success">{`Secure ${activeSignInProfile.badgeText} access`}</div>
                    <h3 data-testid="auth-login-title">{authMode === "change-password" ? "Reset your password" : authMode === "register" ? (registrationRole === "teacher" ? "Create educator account" : "Create student account") : activeSignInProfile.welcomeTitle}</h3>
                    <p>{loginMessage}</p>
                  </div>
                  ) : (
                    <div className="login-card login-summary-card" data-testid="auth-login-card">
                      <h3 data-testid="auth-login-title">{activeSignInProfile.welcomeTitle}</h3>
                      <p>{loginMessage}</p>
                    </div>
                  )}
                  {isStudentLoginView ? (
                    <div className="student-login-strip" aria-label="Student portal highlights">
                      <span>Live schedule access</span>
                      <span>Fee reminders</span>
                      <span>Parent visibility</span>
                    </div>
                  ) : null}
                  <div className="login-form-panel" data-testid="auth-login-form-panel">
                    {authMode === "change-password" ? (
                      <form key="portal-change-password-form" className="mobile-form" onSubmit={handleChangePassword}>
                        <label htmlFor="portalChangeIdentifier">{activeSignInProfile.identifierLabel}</label>
                        <input
                          id="portalChangeIdentifier"
                          name="identifier"
                          type="text"
                          defaultValue={loginIdentifier}
                          placeholder={activeSignInProfile.identifierPlaceholder}
                          required
                        />
                        {passwordRequestId ? (
                          <>
                            <label htmlFor="portalChangeOtp">Email verification code (OTP)</label>
                            <input id="portalChangeOtp" name="otp" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6-digit email code" required />
                          </>
                        ) : null}
                        <label htmlFor="portalChangeNewPassword">New password</label>
                        <div className="portal-password-field">
                          <input
                            id="portalChangeNewPassword"
                            name="newPassword"
                            type={showAuthPassword ? "text" : "password"}
                            minLength="6"
                            placeholder="At least 6 characters"
                            autoComplete="new-password"
                            required
                          />
                          <button
                            className="portal-password-toggle"
                            type="button"
                            onClick={() => setShowAuthPassword((open) => !open)}
                            aria-label={showAuthPassword ? "Hide password" : "Show password"}
                            aria-pressed={showAuthPassword}
                          >
                            {showAuthPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                          </button>
                        </div>
                        <label htmlFor="portalChangeConfirmPassword">Confirm Password</label>
                        <div className="portal-password-field">
                          <input
                            id="portalChangeConfirmPassword"
                            name="confirmPassword"
                            type={showAuthPassword ? "text" : "password"}
                            minLength="6"
                            placeholder="Re-enter new password"
                            autoComplete="new-password"
                            required
                          />
                          <button
                            className="portal-password-toggle"
                            type="button"
                            onClick={() => setShowAuthPassword((open) => !open)}
                            aria-label={showAuthPassword ? "Hide password" : "Show password"}
                            aria-pressed={showAuthPassword}
                          >
                            {showAuthPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                          </button>
                        </div>
                        <button className="button portal-button blue" type="submit">{passwordRequestId ? "Update password" : "Send OTP"}</button>
                        {passwordRequestId ? (
                          <button className="button ghost" type="button" onClick={handleResendPasswordOtp} disabled={passwordOtpResending}>{passwordOtpResending ? "Sending new code..." : "Resend OTP"}</button>
                        ) : null}
                        <button className="button ghost" type="button" onClick={() => { setPasswordOtpResending(false); setShowAuthPassword(false); setAuthMode("login"); }}>Back to login</button>
                      </form>
                    ) : authMode === "login" ? (
                      <form key="portal-login-form" className="mobile-form" onSubmit={handleLoginSubmit}>
                        <label htmlFor="phone">{activeSignInProfile.identifierLabel}</label>
                        <input
                          id="phone"
                          name="phone"
                          type="text"
                          value={loginIdentifier}
                          onChange={(event) => setLoginIdentifier(event.target.value)}
                          placeholder={activeSignInProfile.identifierPlaceholder}
                          required
                        />
                        <label htmlFor="password">Password</label>
                        <div className="portal-password-field">
                          <input
                            id="password"
                            name="password"
                            type={showAuthPassword ? "text" : "password"}
                            placeholder={activeSignInProfile.passwordPlaceholder}
                            autoComplete="current-password"
                            required
                          />
                          <button
                            className="portal-password-toggle"
                            type="button"
                            onClick={() => setShowAuthPassword((open) => !open)}
                            aria-label={showAuthPassword ? "Hide password" : "Show password"}
                            aria-pressed={showAuthPassword}
                          >
                            {showAuthPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                          </button>
                        </div>
                        {loginTotpRequired ? (
                          <>
                            <label htmlFor="portalLoginTotp">Authenticator code</label>
                            <input id="portalLoginTotp" name="totpCode" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6-digit code from your app" required />
                          </>
                        ) : null}
                        <button className="button portal-button blue" type="submit" disabled={loginBusy} aria-busy={loginBusy}>
                          {loginBusy ? <><span className="form-spinner" aria-hidden="true" /> Signing in...</> : "Continue"}
                        </button>
                        {googleSignInAvailable ? (
                          <>
                            <div className="auth-or-divider" aria-hidden="true"><span>or</span></div>
                            <button className="button ghost google-signin-btn" type="button" onClick={handleGoogleSignIn} disabled={googleAuthLoading}>
                              <span className="google-g-mark" aria-hidden="true">G</span>
                              {googleAuthLoading ? "Connecting to Google..." : "Continue with Google"}
                            </button>
                          </>
                        ) : null}
                        {!isAccountsPortal ? (
                          <button
                            className="button ghost"
                            type="button"
                            onClick={() => {
                              setLoginTotpRequired(false);
                              setLoginIdentifier("");
                              setShowAuthPassword(false);
                              setLoginMessage("Create your account with your email, phone number, and a confirmed password. An admin or supervisor will review it before first sign-in.");
                              setAuthMode("register");
                            }}
                          >
                            Create new account
                          </button>
                        ) : null}
                        {!isAccountsPortal ? (
                          <button
                            className="portal-forgot-link"
                            type="button"
                            onClick={() => {
                              setPasswordRequestId("");
                              setPasswordOtpResending(false);
                              setLoginTotpRequired(false);
                              setShowAuthPassword(false);
                              setLoginMessage("Enter your username or registered phone and choose a new password. A 6-digit OTP will be sent by email to your registered email address.");
                              setAuthMode("change-password");
                            }}
                          >
                            Forgot password?
                          </button>
                        ) : null}
                      </form>
                    ) : (
                      <RegistrationFields
                        prefix="register"
                        variant="portal"
                        role={registrationRole}
                        onSubmit={handleRegisterSubmit}
                        onBack={() => {
                          setAuthMode("login");
                          setLoginMessage("Use your username, email, or registered phone number with password to continue.");
                        }}
                      />
                    )}
                  </div>
                </section>
              ) : null}

              {showAccountsDashboard ? (
                <section className="mobile-screen">
                  <div className="portal-topbar student-workspace-topbar">
                    <span>Menu</span>
                    <div>
                      <strong>{`Hi, ${learnerName.toUpperCase()}`}</strong>
                      <small>{currentUser?.role === "accounts" ? "Accounts portal" : `${roleLabel} portal`}</small>
                    </div>
                  </div>
                  <div className="student-workspace-hero">
                    <div>
                      <p className="section-kicker">Accounts workspace</p>
                      <h3>Welcome, {learnerName}. You are signed in as <strong>{currentUser?.role || "accounts"}</strong>.</h3>
                    </div>
                    <div className="student-workspace-mini-stats">
                      <div>
                        <strong>2025–26</strong>
                        <span>financial data</span>
                      </div>
                      <div>
                        <strong>PG</strong>
                        <span>postgres sync</span>
                      </div>
                    </div>
                  </div>
                  <article className="mobile-card class-card">
                    <div className="card-header-line">
                      <span className="badge success">Protected Access</span>
                    </div>
                    <h3>Accounts access active for {learnerName}.</h3>
                    <p>Use the Records, Analytics, Reports, and Enroll tabs below to manage student and teacher accounts.</p>
                  </article>
                </section>
              ) : null}

              {portalScreen === "dashboard" ? (
                <section className="mobile-screen student-dashboard-screen">
                  <div className="portal-topbar student-workspace-topbar">
                    <span>Menu</span>
                    <div>
                      <strong>{`Hi, ${learnerName.toUpperCase()}`}</strong>
                      <small>{activePortalRole === "teacher" ? "Educator" : "Student"} · {classPack.month_label || "This month"}</small>
                    </div>
                  </div>
                  <div className="student-workspace-hero">
                    <div>
                      <p className="section-kicker">This month</p>
                      <h3>See scheduled classes and join when it is time.</h3>
                    </div>
                    <div className="student-workspace-mini-stats">
                      <div>
                        <strong>{Number(classPack.pending) || 0}</strong>
                        <span>pending</span>
                      </div>
                      <div>
                        <strong>{Number(classPack.eligible) || 0}</strong>
                        <span>eligible</span>
                      </div>
                    </div>
                  </div>
                  <article className="mobile-card class-card">
                    <div className="card-header-line">
                      <span className="badge success">Scheduled classes</span>
                    </div>
                    {!classPack.sessions?.length ? (
                      <>
                        <p>{isStudentViewer ? "No class is ready to join yet. When your educator starts an instant live class or schedules a class, Join will appear with educator - subject." : `No classes are scheduled yet. ${Number(classPack.pending) || 0} pending of ${Number(classPack.eligible) || 0} eligible this month.`}</p>
                        {["student", "teacher"].includes(currentUserRole) ? (
                          <button className="button portal-button green instant-entry-button" type="button" onClick={() => navigatePortalView("live")}>
                            {isStudentViewer ? "Open classroom to join" : "Join or start an instant class"}
                          </button>
                        ) : null}
                      </>
                    ) : (
                      <ul className="roster-list">
                        {classPack.sessions.map((session) => (
                          <li key={session.id}>
                            <strong>{isStudentViewer ? educatorSubjectReference(session) : (session.subject || formatMeetingModeLabel(session.mode_label || session.kind || "o2o"))}</strong>
                            <span>{formatMeetingModeLabel(session.mode_label || session.kind || "o2o")} · {formatClassWhen(session.starts_at)} · {session.platform}</span>
                            <span>{isStudentViewer ? "Join scheduled class" : sessionPeopleLabel(session)}</span>
                            <SessionJoinControls session={session} onJoin={joinScheduledClass} joinLabel={isStudentViewer ? "Join scheduled class" : "Join"} role={currentUserRole} now={nowTick} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                  {canScheduleClasses ? (
                    <article className="mobile-card class-card">
                      <div className="card-header-line">
                        <span className="badge gold">Schedule Junnu</span>
                      </div>
                      <p>{meetingMessage}</p>
                      <button className="button portal-button blue" type="button" onClick={() => navigatePortalView("schedule")}>
                        Open schedule page
                      </button>
                    </article>
                  ) : null}
                  <div className="bottom-nav">
                    <button className="bottom-link active" type="button">Classes</button>
                    <button className="bottom-link" type="button" onClick={() => navigatePortalView("live")}>Join</button>
                    {canScheduleClasses ? (
                      <button className="bottom-link" type="button" onClick={() => navigatePortalView("schedule")}>Schedule</button>
                    ) : null}
                  </div>
                </section>
              ) : null}

              {portalScreen === "live" ? (
                <section className="mobile-screen student-live-screen">
                  <div className="portal-topbar centered student-workspace-topbar">
                    <span>Menu</span>
                    <div>
                      <strong>Join class</strong>
                      <small>{classPack.month_label || "This month"} · {Number(classPack.pending) || 0} pending</small>
                    </div>
                  </div>
                  <div className="live-stack">
                    {isStudentViewer && studentLiveRooms.length ? studentLiveRooms.map((room) => (
                      <article className="mobile-card live-card" key={room.room_id || room.id}>
                        <h3>{educatorSubjectReference(room)}</h3>
                        <p className="live-type">Instant live class</p>
                        <p>Join instant live class</p>
                        <button className="button portal-button green" type="button" onClick={() => joinScheduledClass(room)}>Join instant live class</button>
                      </article>
                    )) : null}
                    {!classPack.sessions?.length ? (
                      <article className="mobile-card live-card">
                        <h3>{isStudentViewer ? "No scheduled class to join" : "No class to join"}</h3>
                        <p>{isStudentViewer ? "When your educator schedules a class, Join scheduled class will appear with educator - subject." : `${Number(classPack.pending) || 0} pending of ${Number(classPack.eligible) || 0} eligible this month.`}</p>
                      </article>
                    ) : (
                      classPack.sessions.map((session) => (
                        <article className="mobile-card live-card" key={session.id}>
                          <h3>{isStudentViewer ? educatorSubjectReference(session) : session.subject}</h3>
                          <p className="live-type">{isStudentViewer ? "Scheduled class" : `${formatMeetingModeLabel(session.mode_label || session.kind || "o2o")} · ${session.platform}`}</p>
                          <p>{formatClassWhen(session.starts_at)}</p>
                          <p>{isStudentViewer ? "Join scheduled class" : sessionPeopleLabel(session)}</p>
                          <SessionJoinControls session={session} onJoin={joinScheduledClass} joinLabel={isStudentViewer ? "Join scheduled class" : "Join class"} role={currentUserRole} now={nowTick} />
                        </article>
                      ))
                    )}
                    {isStudentViewer && !studentLiveRooms.length ? (
                      <article className="mobile-card live-card instant-class-card">
                        <div className="card-header-line">
                          <span className="badge gold">Instant live class</span>
                        </div>
                        <h3>Join instant live class</h3>
                        <p>When your educator starts an instant live class, Join instant live class will appear here with educator - subject.</p>
                      </article>
                    ) : null}
                    {canStartInstantClass ? (
                      <article className="mobile-card live-card instant-class-card">
                        <div className="card-header-line">
                          <span className="badge gold">Instant live class</span>
                        </div>
                        <h3>Start a live room now</h3>
                        <p>Open a live class immediately and wait for your {instantCounterpartLabel}. You can share the room link on WhatsApp or by email while you wait.</p>
                        {instantClassOptions.length ? (
                          <>
                            {instantClassOptions.length > 1 ? (
                              <>
                                <label htmlFor="instantClassPartner">{`Choose ${instantCounterpartLabel}`}</label>
                                <select
                                  id="instantClassPartner"
                                  value={instantAssignmentId}
                                  onChange={(event) => setInstantAssignmentId(event.target.value)}
                                >
                                  {instantClassOptions.map(({ assignment, counterpart }) => (
                                    <option key={assignment.id} value={assignment.id}>
                                      {`${counterpart.full_name}${counterpart.phone ? ` · ${counterpart.phone}` : ""}`}
                                    </option>
                                  ))}
                                </select>
                              </>
                            ) : (
                              <p className="instant-partner-line">
                                <strong>{instantClassOptions[0].counterpart.full_name}</strong>
                                {instantClassOptions[0].counterpart.phone ? ` · ${instantClassOptions[0].counterpart.phone}` : ""}
                              </p>
                            )}
                            {instantClassMessage ? <p className="instant-class-message" role="status">{instantClassMessage}</p> : null}
                            <button className="button portal-button green" type="button" onClick={handleStartInstantClass}>
                              Start instant live class
                            </button>
                          </>
                        ) : (
                          <p className="instant-class-message">
                            No {instantCounterpartLabel} is mapped to your account yet. Ask the admin to map you, then try again.
                          </p>
                        )}
                      </article>
                    ) : null}
                  </div>
                  <div className="bottom-nav">
                    <button className="bottom-link" type="button" onClick={() => navigatePortalView("dashboard")}>Classes</button>
                    <button className="bottom-link active" type="button">Join</button>
                    {canScheduleClasses ? (
                      <button className="bottom-link" type="button" onClick={() => navigatePortalView("schedule")}>Schedule</button>
                    ) : null}
                  </div>
                </section>
              ) : null}

              {portalScreen === "history" ? (
                <section className="mobile-screen scheduled-history-screen">
                  <div className="portal-topbar centered student-workspace-topbar">
                    <span>Menu</span>
                    <div>
                      <strong>Scheduled history</strong>
                      <small>Previous months</small>
                    </div>
                  </div>
                  <article className="mobile-card class-card">
                    <div className="card-header-line">
                      <span className="badge">Previous month</span>
                    </div>
                    {historyMonths.length ? (
                      <>
                        <label htmlFor="historyMonth">Choose a month</label>
                        <select id="historyMonth" value={historyMonth} onChange={(event) => setHistoryMonth(event.target.value)}>
                          {historyMonths.map((month) => (
                            <option key={month} value={month}>
                              {new Date(`${month}-01T00:00:00`).toLocaleString("en-IN", { month: "long", year: "numeric" })}
                            </option>
                          ))}
                        </select>
                      </>
                    ) : <p>No scheduled history is available.</p>}
                  </article>
                  {historyMonth ? (
                    <article className="mobile-card class-card">
                      <h3>{new Date(`${historyMonth}-01T00:00:00`).toLocaleString("en-IN", { month: "long", year: "numeric" })} classes</h3>
                      <ul className="roster-list">
                        {classHistory.filter((session) => session.month_key === historyMonth).map((session) => (
                          <li key={session.id}>
                            <strong>{session.subject || formatMeetingModeLabel(session.mode_label || session.kind || "o2o")}</strong>
                            <span>{formatMeetingModeLabel(session.mode_label || session.kind || "o2o")} · {formatClassWhen(session.starts_at)} · {session.platform}</span>
                            <span>{sessionPeopleLabel(session)}</span>
                          </li>
                        ))}
                      </ul>
                    </article>
                  ) : null}
                </section>
              ) : null}

              {portalScreen === "security" ? (
                <section className="mobile-screen security-screen">
                  <div className="portal-topbar centered student-workspace-topbar">
                    <span>Security</span>
                    <div>
                      <strong>Account security</strong>
                      <small>Zero-cost sign-in protection</small>
                    </div>
                  </div>
                  <article className="mobile-card class-card security-card">
                    <div className="card-header-line"><span className="badge success">Email OTP</span></div>
                    <h3>Password changes use email OTP</h3>
                    {securityStatus.loading ? <p>Checking your registered email…</p> : securityStatus.error ? <p className="security-error">{securityStatus.error}</p> : securityStatus.email ? (
                      <>
                        <p>Verification codes are sent to <strong>{securityStatus.email}</strong> when you request a password change. No SMS charges apply.</p>
                        <p className="security-note">A supervisor still approves every password change, and codes expire automatically.</p>
                      </>
                    ) : (
                      <p>No email address is registered. Ask the administrator to add one so you can receive password-change codes.</p>
                    )}
                  </article>
                  <article className="mobile-card class-card security-card">
                    <div className="card-header-line"><span className="badge success">Google</span></div>
                    <h3>Google Sign-In</h3>
                    <p>{googleSignInAvailable ? "Use Continue with Google on the login screen to sign in without a password. The Google email must match the email on your CrabLearn account." : "Google Sign-In is not configured yet. Firebase web settings are needed to enable it."}</p>
                  </article>
                  <article className="mobile-card class-card security-card">
                    <div className="card-header-line"><span className="badge success">Authenticator app</span></div>
                    <h3>Authenticator app</h3>
                    {securityStatus.loading ? <p>Checking authenticator status…</p> : securityStatus.error ? <p className="security-error">{securityStatus.error}</p> : totpSetup ? (
                      <>
                        <p>Scan this QR code with Google Authenticator, Microsoft Authenticator, or Authy, then enter the 6-digit code it shows.</p>
                        <img className="totp-qr" src={totpSetup.qrDataUrl} alt="QR code to add this account to an authenticator app" />
                        <details className="totp-manual">
                          <summary>Can't scan? Enter this setup key manually</summary>
                          <code>{totpSetup.secret}</code>
                        </details>
                        <form className="totp-form" onSubmit={handleTotpSetupConfirm}>
                          <label htmlFor="totpSetupCode">6-digit code from your app</label>
                          <input id="totpSetupCode" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" value={totpSetupCode} onChange={(event) => setTotpSetupCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required />
                          <button className="button portal-button blue" type="submit" disabled={securityBusy}>{securityBusy ? "Verifying..." : "Verify & enable"}</button>
                        </form>
                        <button className="button ghost" type="button" onClick={() => { setTotpSetup(null); setTotpSetupCode(""); setSecurityMessage(""); }} disabled={securityBusy}>Cancel setup</button>
                      </>
                    ) : securityStatus.totpEnabled ? (
                      <>
                        <p><strong>Enabled.</strong> Password sign-in now asks for a 6-digit code from your authenticator app. Google Sign-In remains a separate login option.</p>
                        <form className="totp-form" onSubmit={handleTotpDisable}>
                          <label htmlFor="totpDisableCode">Current authenticator code to turn it off</label>
                          <input id="totpDisableCode" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" value={totpDisableCode} onChange={(event) => setTotpDisableCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required />
                          <button className="button ghost" type="submit" disabled={securityBusy}>{securityBusy ? "Checking..." : "Turn off authenticator app"}</button>
                        </form>
                      </>
                    ) : (
                      <>
                        <p>Use a free authenticator app for a second step at password sign-in. No SMS or email codes are needed.</p>
                        {securityStatus.totpAvailable ? (
                          <button className="button portal-button blue" type="button" onClick={handleTotpSetupStart} disabled={securityBusy}>{securityBusy ? "Preparing..." : "Set up authenticator app"}</button>
                        ) : (
                          <p className="security-note">Authenticator setup requires the PostgreSQL database, which is unavailable right now.</p>
                        )}
                      </>
                    )}
                    {securityMessage ? <p className="security-message" role="status">{securityMessage}</p> : null}
                  </article>
                </section>
              ) : null}

              {portalScreen === "requests" ? (
                <section className="mobile-screen">
                  <div className="portal-topbar">
                    <span>Requests</span>
                    <div>
                      <strong>{`Hi, ${learnerName.toUpperCase()}`}</strong>
                      <small>{currentUser?.role === "supervisor" ? "Supervisor portal" : "Admin portal"}</small>
                    </div>
                  </div>
                  <article className="mobile-card admin-card">
                    <div className="card-header-line"><span className="badge badge-admin">Approval queue</span></div>
                    <h3>Review new requests</h3>
                    <p>{adminActionMessage}</p>
                    <label htmlFor="requestsAdminPassword">Admin / Supervisor Password</label>
                    <input
                      id="requestsAdminPassword"
                      type="password"
                      placeholder="Enter your current password"
                      value={adminPassword}
                      onChange={(event) => setAdminPassword(event.target.value)}
                    />
                  </article>
                  {renderRequestsDesk()}
                </section>
              ) : null}

              {portalScreen === "admin-dashboard" ? (
                <section className="mobile-screen admin-screen">
                  <div className="admin-shell">
                    <aside className="admin-sidebar">
                      <div className="admin-sidebar-brand">
                        <span className="admin-sidebar-mark" aria-hidden="true">CL</span>
                        <div>
                          <strong>crablearn</strong>
                          <small>{privilegedPortalLabel} workspace</small>
                        </div>
                      </div>
                      <nav className="admin-sidebar-nav" aria-label={`${privilegedPortalLabel} dashboard sections`}>
                        {adminNavItems.map((item, index) => {
                          const Icon = item.Icon;
                          const showGroupLabel = index === 0 || adminNavItems[index - 1]?.group !== item.group;
                          const showCount = item.count > 0 || ["people", "classes", "mappings"].includes(item.id);
                          const alertCount = ["requests", "approvals"].includes(item.id) && item.count > 0;
                          return (
                            <Fragment key={item.id}>
                              {showGroupLabel ? <span className="admin-sidebar-label">{item.group}</span> : null}
                              <button
                                type="button"
                                className={`admin-sidebar-item${adminWorkspaceTab === item.id ? " active" : ""}`}
                                aria-current={adminWorkspaceTab === item.id ? "page" : undefined}
                                onClick={() => openAdminTab(item.id)}
                              >
                                <span className="admin-sidebar-item-main">
                                  {Icon ? <Icon size={16} strokeWidth={1.9} className="admin-sidebar-item-icon" aria-hidden="true" /> : null}
                                  <span>{item.label}</span>
                                </span>
                                {showCount ? (
                                  <span className={`admin-sidebar-count${alertCount ? " admin-sidebar-count--alert" : ""}`}>{item.count}</span>
                                ) : null}
                              </button>
                            </Fragment>
                          );
                        })}
                      </nav>
                      <div className="admin-sidebar-account">
                        <span>Signed in as</span>
                        <strong>{learnerName}</strong>
                        <small>{formatPortalRoleLabel(currentUserRole)}</small>
                      </div>
                      <div className="admin-sidebar-footnote">
                        <ShieldCheck size={13} aria-hidden="true" />
                        <span>Secure admin workspace</span>
                      </div>
                    </aside>

                    <main className="admin-main">
                      <header className="admin-topline">
                        <div className="admin-topline-copy">
                          <span className="admin-topline-eyebrow">
                            <Sparkles size={13} aria-hidden="true" />
                            {privilegedPortalLabel} control center
                          </span>
                          <h3>{activeAdminNav.label}</h3>
                          <p>{activeAdminNav.description}</p>
                        </div>
                        <div className="admin-topline-actions">
                          <span className="admin-date-chip">
                            <CalendarDays size={14} aria-hidden="true" />
                            {new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}
                          </span>
                          <button
                            className="admin-btn admin-btn--ghost"
                            type="button"
                            onClick={() => openWorkspace("teacher")}
                          >
                            Educator workspace
                          </button>
                          <button
                            className="admin-btn admin-btn--primary admin-refresh-btn"
                            type="button"
                            onClick={handleAdminRefresh}
                            disabled={adminUsersLoading}
                          >
                            <RefreshCw size={15} aria-hidden="true" className={adminUsersLoading ? "admin-refresh-spin" : undefined} />
                            {adminUsersLoading ? "Refreshing..." : "Refresh data"}
                          </button>
                        </div>
                      </header>

                      {["accounts", "requests"].includes(adminWorkspaceTab) ? null : (
                        <div className="admin-kpi-grid">
                          <button className="admin-kpi-card" type="button" onClick={() => openAdminPeople("students")}>
                            <span className="admin-kpi-top">
                              <span className="admin-kpi-icon" aria-hidden="true"><Users size={18} /></span>
                              <span className="admin-kpi-label">students</span>
                            </span>
                            <strong>{adminStudentRows.length}</strong>
                            <small>{adminStudentRows.filter((person) => person.rosterEntry).length} accounts_roster + {adminLoginOnlyStudentCount} login_only</small>
                          </button>
                          <button className="admin-kpi-card" type="button" onClick={() => openAdminPeople("educators")}>
                            <span className="admin-kpi-top">
                              <span className="admin-kpi-icon" aria-hidden="true"><GraduationCap size={18} /></span>
                              <span className="admin-kpi-label">educators</span>
                            </span>
                            <strong>{adminEducatorRows.length}</strong>
                            <small>{adminEducatorRows.filter((person) => person.rosterEntry).length} accounts_roster + {adminLoginOnlyEducatorCount} login_only</small>
                          </button>
                          <button className="admin-kpi-card" type="button" onClick={() => openAdminTab("classes")}>
                            <span className="admin-kpi-top">
                              <span className="admin-kpi-icon" aria-hidden="true"><CalendarDays size={18} /></span>
                              <span className="admin-kpi-label">classes</span>
                            </span>
                            <strong>{adminClasses.length}</strong>
                            <small>{adminUpcomingClasses.length} upcoming</small>
                          </button>
                          <button className="admin-kpi-card" type="button" onClick={() => openAdminTab("mappings")}>
                            <span className="admin-kpi-top">
                              <span className="admin-kpi-icon" aria-hidden="true"><GitBranch size={18} /></span>
                              <span className="admin-kpi-label">mappings</span>
                            </span>
                            <strong>{mappedRoster.length + adminRoster.mappings.length}</strong>
                            <small>{mappedRoster.length} live_class + {adminRoster.mappings.length} accounts_roster</small>
                          </button>
                        </div>
                      )}

                      {adminUsersLoading && !adminPeopleRows.length ? (
                        <div className="admin-panel admin-loading-panel">Loading admin data...</div>
                      ) : (
                        <>
                          {adminWorkspaceTab === "people" ? (
                            <section className="admin-panel admin-panel--people">
                              <div className="admin-panel-head admin-panel-head--split">
                                <div>
                                  <h4>User directory</h4>
                                  <p>{adminFilteredPeople.length} matching {adminFilteredPeople.length === 1 ? "person" : "people"} from login accounts and the Accounts roster. Duplicate logins are merged; Account IDs distinguish matching names.</p>
                                </div>
                                <div className="admin-toolbar-actions admin-people-add-actions">
                                  <button className="admin-btn admin-btn--primary" type="button" onClick={() => setAddAccountRole("student")}>+ Enroll student / educator</button>
                                </div>
                              </div>
                              <details className="admin-people-guide-details">
                                <summary>
                                  <span className="admin-guide-step">?</span>
                                  <strong>How to add, edit, or map students &amp; educators</strong>
                                  <span className="admin-guide-toggle">Show guide</span>
                                </summary>
                                <div className="admin-people-guide">
                                <div className="admin-people-guide-item">
                                  <span className="admin-guide-step">1</span>
                                  <div>
                                    <strong>Enroll a student or educator</strong>
                                    <p>Click <b>+ Enroll student / educator</b> above, then choose <b>Student</b> or <b>Educator</b> as the first option. This creates an approved login; a phone number or email is required. Both roles can include date of birth, gender, and address; students also get grade/class and subjects.</p>
                                  </div>
                                </div>
                                <div className="admin-people-guide-item">
                                  <span className="admin-guide-step">2</span>
                                  <div>
                                    <strong>Modify existing details</strong>
                                    <p>Click <b>Edit</b> on the row to update name, contacts, password, date of birth, gender, and address. Students also have <b>grade/class and subjects</b>; educators have <b>qualification and specialization</b> (choose a suggestion or type your own). Roster-only rows can be edited here but do not get a login.</p>
                                  </div>
                                </div>
                                <div className="admin-people-guide-item">
                                  <span className="admin-guide-step">3</span>
                                  <div>
                                    <strong>Connect student and educator</strong>
                                    <p>After adding someone, open <b>Mappings</b> to link the pair so classes can be scheduled. Use <b>Import roster mappings</b> to bring in Accounts workbook people in bulk.</p>
                                  </div>
                                </div>
                                <div className="admin-people-guide-item">
                                  <span className="admin-guide-step">4</span>
                                  <div>
                                    <strong>Exit / Retire or reactivate</strong>
                                    <p>Use <b>Exit</b> on a row to offboard. Sign-in and live-room access are blocked, active mappings are removed, and upcoming classes are cancelled while history is kept. Use <b>Reactivate</b> to restore access.</p>
                                  </div>
                                </div>
                                </div>
                              </details>
                              {adminPeopleNotice ? (
                                <div className="admin-people-notice" role="status">{adminPeopleNotice}</div>
                              ) : null}
                              <div className="admin-table-toolbar">
                                <label className="admin-filter-field admin-filter-field--search">
                                  <span>Search</span>
                                  <input
                                    type="search"
                                    value={adminPeopleSearch}
                                    onChange={(event) => setAdminPeopleSearch(event.target.value)}
                                    placeholder="Name, phone, email, account ID, or role..."
                                    aria-label="Search users"
                                  />
                                </label>
                                <label className="admin-filter-field">
                                  <span>Role</span>
                                  <select value={adminPeopleFilter} onChange={(event) => setAdminPeopleFilter(event.target.value)} aria-label="Filter by role">
                                    <option value="all">All roles</option>
                                    <option value="students">Students ({adminStudentRows.length})</option>
                                    <option value="educators">Educators ({adminEducatorRows.length})</option>
                                    <option value="staff">Staff ({adminStaffRows.length})</option>
                                  </select>
                                </label>
                                <label className="admin-filter-field">
                                  <span>Status</span>
                                  <select value={adminPeopleStatusFilter} onChange={(event) => setAdminPeopleStatusFilter(event.target.value)} aria-label="Filter by status">
                                    <option value="all">All statuses</option>
                                    <option value="approved">Approved</option>
                                    <option value="pending">Pending</option>
                                    <option value="denied">Denied</option>
                                    <option value="roster">No login (roster only)</option>
                                    <option value="exited">Exited / Retired</option>
                                  </select>
                                </label>
                                <button className="admin-btn admin-btn--ghost" type="button" onClick={clearAdminPeopleFilters}>Clear</button>
                              </div>
                              {adminVisiblePeople.length ? (
                                <>
                                  <div className="admin-table-wrap" ref={adminPeopleTableWrapRef}>
                                    <table className="admin-table admin-table--people">
                                      <thead>
                                        <tr>
                                          <th>S.No</th>
                                          <AdminSortHeader label="Name" column="name" sort={adminPeopleSort} onSort={sortAdminPeople} />
                                          <AdminSortHeader label="Role" column="role" sort={adminPeopleSort} onSort={sortAdminPeople} />
                                          <AdminSortHeader label="Account ID" column="identifier" sort={adminPeopleSort} onSort={sortAdminPeople} />
                                          <AdminSortHeader label="Contact" column="contact" sort={adminPeopleSort} onSort={sortAdminPeople} />
                                          <AdminSortHeader label="Classes" column="scheduledClasses" sort={adminPeopleSort} onSort={sortAdminPeople} align="number" />
                                          <AdminSortHeader label="Records" column="accountRecords" sort={adminPeopleSort} onSort={sortAdminPeople} align="number" />
                                          <AdminSortHeader label="Mapping" column="mapping" sort={adminPeopleSort} onSort={sortAdminPeople} />
                                          <AdminSortHeader label="Login Status" column="status" sort={adminPeopleSort} onSort={sortAdminPeople} />
                                          <th className="admin-action-head">Actions</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {adminVisiblePeople.map((person, index) => {
                                          const initials = String(person.fullName || "?").trim().split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "?";
                                          const mappingPreview = person.mappingNames.slice(0, 3).join(", ");
                                          const moreMappingCount = Math.max(0, person.mappingNames.length - 3);
                                          const supportsClasses = ["student", "teacher"].includes(person.role);
                                          const isExpanded = expandedAdminPersonKey === person.key;
                                          const sourceLabel = person.rosterEntry
                                            ? (person.loginUser ? "Login account + Accounts roster" : "Accounts roster only")
                                            : "Login account only";
                                          return (
                                            <Fragment key={person.key}>
                                              <tr
                                                className={`admin-data-row${isExpanded ? " is-expanded" : ""}`}
                                                onClick={() => toggleAdminPersonDetails(person.key)}
                                              >
                                                <td className="admin-table-index">{(adminPeoplePageSafe - 1) * adminPeoplePageSizeValue + index + 1}</td>
                                                <td>
                                                  <button
                                                    type="button"
                                                    className="admin-name-cell admin-row-trigger"
                                                    onClick={(event) => {
                                                      event.stopPropagation();
                                                      toggleAdminPersonDetails(person.key);
                                                    }}
                                                    aria-expanded={isExpanded}
                                                  >
                                                    <span className="admin-avatar" aria-hidden="true">{initials}</span>
                                                    <span className="admin-row-title"><strong>{person.fullName}</strong></span>
                                                    <span className={`admin-row-chevron${isExpanded ? " open" : ""}`} aria-hidden="true">›</span>
                                                  </button>
                                                </td>
                                                <td>
                                                  <span className={`admin-badge admin-role-badge admin-role-badge--${person.role}`}>{person.role === "teacher" ? "Educator" : formatAdminDisplayLabel(person.role)}</span>
                                                </td>
                                                <td>
                                                  {person.identifier ? <code className="admin-code">{person.identifier}</code> : <span className="admin-cell-muted">—</span>}
                                                </td>
                                                <td>
                                                  {person.phone || person.email ? (
                                                    <div className="admin-contact-cell">
                                                      {person.phone ? <span>{person.phone}</span> : null}
                                                      {person.email ? <small>{person.email}</small> : null}
                                                    </div>
                                                  ) : (
                                                    <span className="admin-cell-muted">—</span>
                                                  )}
                                                </td>
                                                <td className="admin-table-number">{supportsClasses ? person.scheduledClasses : "—"}</td>
                                                <td className="admin-table-number">{supportsClasses ? person.accountRecords : "—"}</td>
                                                <td>
                                                  {person.mappingNames.length ? (
                                                    <span className="admin-mapping-cell" title={person.mappingNames.join(", ")}>
                                                      {mappingPreview}{moreMappingCount ? ` +${moreMappingCount}` : ""}
                                                    </span>
                                                  ) : (
                                                    <span className="admin-cell-muted">—</span>
                                                  )}
                                                </td>
                                                <td>
                                                  {person.status === "roster" ? (
                                                    <span className="admin-badge admin-badge--muted">No Login</span>
                                                  ) : (
                                                    <span className={`admin-badge admin-badge--${person.status}`}>{formatAdminDisplayLabel(person.status)}</span>
                                                  )}
                                                </td>
                                                <td className="admin-action-cell">
                                                  <div className="admin-action-stack">
                                                    <button
                                                      className="admin-action-classes"
                                                      type="button"
                                                      title="Open scheduled classes for this person"
                                                      onClick={(event) => {
                                                        event.stopPropagation();
                                                        openAdminPersonClasses(person);
                                                      }}
                                                    >
                                                      Classes ({person.scheduledClasses})
                                                    </button>
                                                    <div className="admin-action-icon-row">
                                                      {canEditAdminPerson(person) ? (
                                                        <button
                                                          className="admin-action-edit"
                                                          type="button"
                                                          title={`Edit ${person.fullName}`}
                                                          aria-label={`Edit ${person.fullName}`}
                                                          onClick={(event) => {
                                                            event.stopPropagation();
                                                            openEditAccount(person);
                                                          }}
                                                        >
                                                          Edit
                                                        </button>
                                                      ) : null}
                                                      <AdminIconButton
                                                        tone="yellow"
                                                        label={`Open details for ${person.fullName}`}
                                                        icon="eye"
                                                        onClick={() => toggleAdminPersonDetails(person.key)}
                                                      />
                                                      {person.mappingNames.length ? (
                                                        <AdminIconButton
                                                          tone="green"
                                                          label={`View mappings for ${person.fullName}`}
                                                          icon="link"
                                                          onClick={() => openAdminPersonMappings(person)}
                                                        />
                                                      ) : null}
                                                      {canEditAdminPerson(person) ? (
                                                        person.status === "exited" ? (
                                                          <AdminIconButton
                                                            tone="green"
                                                            label={`Reactivate ${person.fullName}`}
                                                            icon="restore"
                                                            onClick={() => openOffboardPerson(person)}
                                                          />
                                                        ) : (
                                                          <AdminIconButton
                                                            tone="red"
                                                            label={`Exit / retire ${person.fullName}`}
                                                            icon="offboard"
                                                            onClick={() => openOffboardPerson(person)}
                                                          />
                                                        )
                                                      ) : null}
                                                    </div>
                                                  </div>
                                                </td>
                                              </tr>
                                              {isExpanded ? (
                                                <tr className="admin-detail-row">
                                                  <td colSpan={7}>
                                                    <div className="admin-detail-panel">
                                                      <div className="admin-detail-grid">
                                                        <div className="admin-detail-item">
                                                          <span>source</span>
                                                          <strong>{sourceLabel}</strong>
                                                        </div>
                                                        <div className="admin-detail-item">
                                                          <span>contact</span>
                                                          <strong>{[person.phone, person.email].filter(Boolean).join(" · ") || "Not available"}</strong>
                                                        </div>
                                                        <div className="admin-detail-item">
                                                          <span>account_id</span>
                                                          <strong>{person.identifier || "—"}</strong>
                                                        </div>
                                                        {person.role === "teacher" && (person.loginUser?.qualification || person.qualification || person.loginUser?.specialization || person.specialization) ? (
                                                          <div className="admin-detail-item">
                                                            <span>educator details</span>
                                                            <strong>{[person.loginUser?.qualification || person.qualification, person.loginUser?.specialization || person.specialization].filter(Boolean).join(" · ")}</strong>
                                                          </div>
                                                        ) : null}
                                                        {person.role === "student" ? (
                                                          <>
                                                            <div className="admin-detail-item">
                                                              <span>grade</span>
                                                              <strong>{person.grade || "Not set"}</strong>
                                                            </div>
                                                            <div className="admin-detail-item">
                                                              <span>subjects</span>
                                                              <strong>{person.subjects || "Not set"}</strong>
                                                            </div>
                                                          </>
                                                        ) : null}
                                                        {[person.addressLine1, person.addressLine2, person.city, person.state, person.postalCode, person.country].some(Boolean) ? (
                                                          <div className="admin-detail-item">
                                                            <span>address</span>
                                                            <strong>{[person.addressLine1, person.addressLine2, person.city, person.state, person.postalCode, person.country].filter(Boolean).join(", ")}</strong>
                                                          </div>
                                                        ) : null}
                                                        <div className="admin-detail-item">
                                                          <span>login_status</span>
                                                          <strong>{person.status === "roster" ? "no_login" : toSnakeCase(person.status)}</strong>
                                                        </div>
                                                        <div className="admin-detail-item admin-detail-item--metric">
                                                          <span>scheduled_classes</span>
                                                          <strong>{supportsClasses ? person.scheduledClasses : "—"}</strong>
                                                        </div>
                                                        <div className="admin-detail-item admin-detail-item--metric">
                                                          <span>accounts_records</span>
                                                          <strong>{supportsClasses ? person.accountRecords : "—"}</strong>
                                                        </div>
                                                      </div>
                                                      <div className="admin-detail-mappings">
                                                        <span className="admin-detail-label">
                                                          {person.role === "student" ? "mapped_educators" : person.role === "teacher" ? "mapped_students" : "mappings"}
                                                        </span>
                                                        <div className="admin-detail-tags">
                                                          {person.mappingNames.length ? (
                                                            person.mappingNames.map((name, nameIndex) => (
                                                              <span className="admin-detail-tag" key={`${person.key}-tag-${nameIndex}`}>{name}</span>
                                                            ))
                                                          ) : (
                                                            <span className="admin-cell-muted">None</span>
                                                          )}
                                                        </div>
                                                      </div>
                                                      <div className="admin-detail-actions">
                                                        {canEditAdminPerson(person) ? (
                                                          <button
                                                            className="admin-btn admin-btn--primary admin-btn--small"
                                                            type="button"
                                                            onClick={(event) => {
                                                              event.stopPropagation();
                                                              openEditAccount(person);
                                                            }}
                                                          >
                                                            Edit profile
                                                          </button>
                                                        ) : null}
                                                        {canEditAdminPerson(person) ? (
                                                          person.status === "exited" ? (
                                                            <button
                                                              className="admin-btn admin-btn--success admin-btn--small"
                                                              type="button"
                                                              onClick={(event) => {
                                                                event.stopPropagation();
                                                                openOffboardPerson(person);
                                                              }}
                                                            >
                                                              Reactivate account
                                                            </button>
                                                          ) : (
                                                            <button
                                                              className="admin-btn admin-btn--danger admin-btn--small"
                                                              type="button"
                                                              onClick={(event) => {
                                                                event.stopPropagation();
                                                                openOffboardPerson(person);
                                                              }}
                                                            >
                                                              Exit / Retire
                                                            </button>
                                                          )
                                                        ) : null}
                                                        {supportsClasses && person.scheduledClasses > 0 ? (
                                                          <button
                                                            className="admin-btn admin-btn--primary admin-btn--small"
                                                            type="button"
                                                            onClick={(event) => {
                                                              event.stopPropagation();
                                                              openAdminPersonClasses(person);
                                                            }}
                                                          >
                                                            View classes
                                                            </button>
                                                        ) : null}
                                                        {person.status === "exited" ? (
                                                          <span className="admin-edit-note">Exited / Retired — sign-in is blocked and active mappings were removed. Use Reactivate account when the person returns.</span>
                                                        ) : !person.loginUser && canEditAdminPerson(person) ? (
                                                          <span className="admin-edit-note">Roster-only record — name, contact details and educator details can be updated here. No login is created.</span>
                                                        ) : null}
                                                        {person.mappingNames.length ? (
                                                          <button
                                                            className="admin-btn admin-btn--ghost admin-btn--small"
                                                            type="button"
                                                            onClick={(event) => {
                                                              event.stopPropagation();
                                                              openAdminPersonMappings(person);
                                                            }}
                                                          >
                                                            View mappings
                                                          </button>
                                                        ) : null}
                                                        <button
                                                          className="admin-btn admin-btn--ghost admin-btn--small"
                                                          type="button"
                                                          onClick={(event) => {
                                                            event.stopPropagation();
                                                            setExpandedAdminPersonKey("");
                                                          }}
                                                        >
                                                          Close
                                                        </button>
                                                      </div>
                                                    </div>
                                                  </td>
                                                </tr>
                                              ) : null}
                                            </Fragment>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                  <div className="admin-table-footer admin-people-footer">
                                    <div className="admin-people-footer-left">
                                      <span>
                                        Showing {(adminPeoplePageSafe - 1) * adminPeoplePageSizeValue + 1}–{Math.min(adminPeoplePageSafe * adminPeoplePageSizeValue, adminFilteredPeople.length)} of {adminFilteredPeople.length} users
                                      </span>
                                      <label className="admin-rows-control">
                                        <span>Rows per page</span>
                                        <select value={String(adminPeoplePageSize)} onChange={handleAdminPeoplePageSizeChange} aria-label="Rows per page">
                                          <option value="auto">Auto — fill screen ({adminAutoPeopleRows})</option>
                                          {ADMIN_PEOPLE_PAGE_SIZE_OPTIONS.map((size) => (
                                            <option key={size} value={String(size)}>{size}</option>
                                          ))}
                                          <option value="all">All (scroll)</option>
                                        </select>
                                      </label>
                                      <button
                                        className={`admin-btn admin-btn--ghost admin-btn--small admin-scroll-toggle${adminPeoplePageSize === "all" ? " is-active" : ""}`}
                                        type="button"
                                        aria-pressed={adminPeoplePageSize === "all"}
                                        onClick={() => applyAdminPeoplePageSize(adminPeoplePageSize === "all" ? "auto" : "all")}
                                      >
                                        {adminPeoplePageSize === "all" ? "Back to pages" : "Scroll all rows"}
                                      </button>
                                      {adminPeoplePageSize === "all" ? (
                                        <span className="admin-scroll-note">Scroll inside the table to view all rows</span>
                                      ) : adminPeoplePageSize !== "auto" && adminPeoplePageSizeValue > 10 && adminFilteredPeople.length > adminPeoplePageSizeValue ? (
                                        <span className="admin-scroll-note">Scroll inside the table for more rows</span>
                                      ) : null}
                                    </div>
                                    {adminPeoplePageCount > 1 ? (
                                      <div className="admin-pagination">
                                        <button className="admin-page-btn" type="button" onClick={() => setAdminPeoplePage(adminPeoplePageSafe - 1)} disabled={adminPeoplePageSafe <= 1}>
                                          Previous
                                        </button>
                                        {adminPeoplePageNumbers.map((pageNumber) => (
                                          <button
                                            key={pageNumber}
                                            className={`admin-page-btn${adminPeoplePageSafe === pageNumber ? " active" : ""}`}
                                            type="button"
                                            aria-current={adminPeoplePageSafe === pageNumber ? "page" : undefined}
                                            onClick={() => setAdminPeoplePage(pageNumber)}
                                          >
                                            {pageNumber}
                                          </button>
                                        ))}
                                        <button className="admin-page-btn" type="button" onClick={() => setAdminPeoplePage(adminPeoplePageSafe + 1)} disabled={adminPeoplePageSafe >= adminPeoplePageCount}>
                                          Next
                                        </button>
                                      </div>
                                    ) : null}
                                  </div>
                                </>
                              ) : (
                              <div className="admin-empty">No users match these filters.</div>
                              )}
                            </section>
                          ) : null}

                          {adminWorkspaceTab === "classes" ? (
                            <section className="admin-panel">
                              <div className="admin-section-block admin-live-rooms">
                                <div className="admin-block-head">
                                  <div>
                                    <h5>Live now — instant classrooms</h5>
                                    <p>Join any active instant class as a supervisor. Upcoming and live scheduled classes can be joined from the list below.</p>
                                  </div>
                                  <div className="admin-live-room-actions">
                                    <span className={`admin-live-count${adminLiveRooms.length ? " is-live" : ""}`}>{adminLiveRooms.length ? `${adminLiveRooms.length} live` : "No instant rooms active"}</span>
                                    <button className="admin-btn admin-btn--ghost admin-btn--small" type="button" onClick={loadAdminLiveRooms} disabled={adminLiveRoomsBusy}>
                                      {adminLiveRoomsBusy ? "Refreshing..." : "Refresh"}
                                    </button>
                                  </div>
                                </div>
                                {adminLiveRoomsError ? <p className="admin-inline-message" role="alert">{adminLiveRoomsError}</p> : null}
                                {adminLiveRooms.length ? (
                                  <div className="admin-live-room-grid">
                                    {adminLiveRooms.map((room) => (
                                      <article className="admin-live-room" key={room.room_id}>
                                        <div className="admin-live-room-info">
                                          <span className="admin-live-badge"><span /> Live</span>
                                          <strong>{room.teacher?.full_name || "Educator"} ↔ {room.student?.full_name || "Student"}</strong>
                                          <small>Instant o2o · {room.active_peer_count || 1} participant{(room.active_peer_count || 1) === 1 ? "" : "s"} online</small>
                                        </div>
                                        <button
                                          className="admin-btn admin-btn--primary"
                                          type="button"
                                          onClick={() => joinScheduledClass(room)}
                                        >
                                          Join class
                                        </button>
                                      </article>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="admin-mapping-note">No instant classroom is active right now. As soon as a student or educator starts one, a Join class button will appear here automatically.</p>
                                )}
                              </div>
                              <div className="admin-panel-head admin-panel-head--split">
                                <div>
                                  <h4>All scheduled classes</h4>
                                  <p>{adminFilteredClasses.length} matching classes · {adminUpcomingClasses.length} upcoming.</p>
                                </div>
                                <div className="admin-toolbar-actions">
                                  <div className="admin-segmented" role="tablist" aria-label="Class filters">
                                    {[["all", "All classes"], ["upcoming", "Upcoming"]].map(([value, label]) => (
                                      <button
                                        key={value}
                                        type="button"
                                        className={adminClassFilter === value ? "active" : ""}
                                        aria-pressed={adminClassFilter === value}
                                        onClick={() => {
                                          setAdminClassFilter(value);
                                          if (adminClassSort.key === "starts_at") {
                                            setAdminClassSort({ key: "starts_at", direction: value === "upcoming" ? "asc" : "desc" });
                                          }
                                        }}
                                      >
                                        {label}
                                      </button>
                                    ))}
                                  </div>
                                  <button className="admin-btn admin-btn--primary" type="button" onClick={() => navigatePortalView("schedule")}>
                                    Schedule a class
                                  </button>
                                </div>
                              </div>
                              <div className="admin-table-toolbar admin-table-toolbar--compact admin-classes-toolbar">
                                <label className="admin-filter-field admin-filter-field--search">
                                  <span>Search classes</span>
                                  <input
                                    type="search"
                                    value={adminClassSearch}
                                    onChange={(event) => setAdminClassSearch(event.target.value)}
                                    placeholder="Class, educator, or student..."
                                    aria-label="Search classes"
                                  />
                                </label>
                                <button className="admin-btn admin-btn--ghost" type="button" onClick={() => setAdminClassSearch("")}>Clear</button>
                              </div>
                              {adminVisibleClasses.length ? (
                                <>
                                  <div className="admin-table-wrap">
                                    <table className="admin-table admin-table--classes">
                                      <thead>
                                        <tr>
                                          <th>S.No</th>
                                          <AdminSortHeader label="Class Name" column="class" sort={adminClassSort} onSort={sortAdminClasses} />
                                          <AdminSortHeader label="Date & Time" column="starts_at" sort={adminClassSort} onSort={sortAdminClasses} />
                                          <AdminSortHeader label="Educator" column="educator" sort={adminClassSort} onSort={sortAdminClasses} />
                                          <AdminSortHeader label="Students" column="students" sort={adminClassSort} onSort={sortAdminClasses} />
                                          <AdminSortHeader label="Mode" column="mode" sort={adminClassSort} onSort={sortAdminClasses} />
                                          <AdminSortHeader label="Duration" column="duration" sort={adminClassSort} onSort={sortAdminClasses} align="number" />
                                          <AdminSortHeader label="Status" column="status" sort={adminClassSort} onSort={sortAdminClasses} />
                                          <th className="admin-action-head">Actions</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {adminVisibleClasses.map((session, index) => {
                                          const classKey = String(session.meeting_id || session.id);
                                          const isExpanded = expandedAdminClassKey === classKey;
                                          const state = classJoinState(session, nowTick, currentUserRole);
                                          const participants = sessionParticipantNames(session);
                                          const statusLabel = state.key === "live" ? "live" : state.key === "expired" ? "past" : toSnakeCase(state.label);
                                          const classTitle = session.subject || session.title || formatMeetingModeLabel(session.mode_label || session.kind || "o2o") || "Class";
                                          return (
                                            <Fragment key={classKey}>
                                              <tr
                                                className={`admin-data-row${isExpanded ? " is-expanded" : ""}`}
                                                onClick={() => toggleAdminClassDetails(classKey)}
                                              >
                                                <td className="admin-table-index">{(adminClassPageSafe - 1) * ADMIN_TABLE_PAGE_SIZE + index + 1}</td>
                                                <td>
                                                  <button
                                                    type="button"
                                                    className="admin-class-trigger admin-row-trigger"
                                                    onClick={(event) => {
                                                      event.stopPropagation();
                                                      toggleAdminClassDetails(classKey);
                                                    }}
                                                    aria-expanded={isExpanded}
                                                  >
                                                    <span className="admin-row-title"><strong>{classTitle}</strong></span>
                                                    <span className={`admin-row-chevron${isExpanded ? " open" : ""}`} aria-hidden="true">›</span>
                                                  </button>
                                                </td>
                                                <td>{formatClassWhen(session.starts_at)}</td>
                                                <td>{participants.teachers}</td>
                                                <td>{participants.students}</td>
                                                <td>{`${formatAdminModeLabel(session.mode_label || session.kind || "o2o")}${session.platform ? ` · ${String(session.platform).toLowerCase() === "junnu" ? "Junnu" : formatAdminDisplayLabel(session.platform)}` : ""}`}</td>
                                                <td className="admin-table-number">{Number(session.duration_min) || 45} min</td>
                                                <td>
                                                  <span className={`admin-badge admin-badge--class-${state.key}`}>{formatAdminDisplayLabel(statusLabel)}</span>
                                                </td>
                                                <td className="admin-action-cell">
                                                  <div className="admin-action-stack">
                                                    {state.canJoin ? (
                                                      <button
                                                        className="admin-action-join"
                                                        type="button"
                                                        onClick={(event) => {
                                                          event.stopPropagation();
                                                          joinScheduledClass(session);
                                                        }}
                                                      >
                                                        {state.key === "upcoming" ? "Start early" : "Join"}
                                                      </button>
                                                    ) : null}
                                                    <div className="admin-action-icon-row">
                                                      <AdminIconButton
                                                        tone="yellow"
                                                        label={`Open details for ${classTitle}`}
                                                        icon="eye"
                                                        onClick={() => toggleAdminClassDetails(classKey)}
                                                      />
                                                    </div>
                                                  </div>
                                                </td>
                                              </tr>
                                              {isExpanded ? (
                                                <tr className="admin-detail-row">
                                                  <td colSpan={9}>
                                                    <div className="admin-detail-panel">
                                                      <div className="admin-detail-grid admin-detail-grid--classes">
                                                        <div className="admin-detail-item">
                                                          <span>class_name</span>
                                                          <strong>{classTitle}</strong>
                                                        </div>
                                                        <div className="admin-detail-item">
                                                          <span>date_time</span>
                                                          <strong>{formatClassWhen(session.starts_at)}</strong>
                                                        </div>
                                                        <div className="admin-detail-item">
                                                          <span>educator</span>
                                                          <strong>{participants.teachers}</strong>
                                                        </div>
                                                        <div className="admin-detail-item">
                                                          <span>students</span>
                                                          <strong>{participants.students}</strong>
                                                        </div>
                                                        <div className="admin-detail-item">
                                                          <span>mode</span>
                                                          <strong>{`${formatAdminModeLabel(session.mode_label || session.kind || "o2o")}${session.platform ? ` · ${String(session.platform).toLowerCase() === "junnu" ? "Junnu" : formatAdminDisplayLabel(session.platform)}` : ""}`}</strong>
                                                        </div>
                                                        <div className="admin-detail-item">
                                                          <span>duration</span>
                                                          <strong>{Number(session.duration_min) || 45} min</strong>
                                                        </div>
                                                        <div className="admin-detail-item">
                                                          <span>status</span>
                                                          <strong>{statusLabel}</strong>
                                                        </div>
                                                        <div className="admin-detail-item">
                                                          <span>class_id</span>
                                                          <strong>{session.meeting_id || session.id}</strong>
                                                        </div>
                                                      </div>
                                                      <div className="admin-detail-actions">
                                                        {state.canJoin ? (
                                                          <button
                                                            className="admin-btn admin-btn--success admin-btn--small"
                                                            type="button"
                                                            onClick={(event) => {
                                                              event.stopPropagation();
                                                              joinScheduledClass(session);
                                                            }}
                                                          >
                                                            {state.key === "upcoming" ? "Start early" : "Join"}
                                                          </button>
                                                        ) : null}
                                                        <button
                                                          className="admin-btn admin-btn--ghost admin-btn--small"
                                                          type="button"
                                                          onClick={(event) => {
                                                            event.stopPropagation();
                                                            setExpandedAdminClassKey("");
                                                          }}
                                                        >
                                                          Close
                                                        </button>
                                                      </div>
                                                    </div>
                                                  </td>
                                                </tr>
                                              ) : null}
                                            </Fragment>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                  <div className="admin-table-footer">
                                    <span>
                                      Showing {(adminClassPageSafe - 1) * ADMIN_TABLE_PAGE_SIZE + 1}–{Math.min(adminClassPageSafe * ADMIN_TABLE_PAGE_SIZE, adminSortedClasses.length)} of {adminSortedClasses.length} classes
                                    </span>
                                    {adminClassPageCount > 1 ? (
                                      <div className="admin-pagination">
                                        <button className="admin-page-btn" type="button" onClick={() => setAdminClassPage(adminClassPageSafe - 1)} disabled={adminClassPageSafe <= 1}>
                                          Previous
                                        </button>
                                        {Array.from({ length: adminClassPageCount }, (_, pageIndex) => pageIndex + 1).map((pageNumber) => (
                                          <button
                                            key={pageNumber}
                                            className={`admin-page-btn${adminClassPageSafe === pageNumber ? " active" : ""}`}
                                            type="button"
                                            aria-current={adminClassPageSafe === pageNumber ? "page" : undefined}
                                            onClick={() => setAdminClassPage(pageNumber)}
                                          >
                                            {pageNumber}
                                          </button>
                                        ))}
                                        <button className="admin-page-btn" type="button" onClick={() => setAdminClassPage(adminClassPageSafe + 1)} disabled={adminClassPageSafe >= adminClassPageCount}>
                                          Next
                                        </button>
                                      </div>
                                    ) : null}
                                  </div>
                                </>
                              ) : (
                                <div className="admin-empty">
                                  {adminClassQuery ? "No classes match this search." : adminClassFilter === "upcoming" ? "No upcoming classes." : "No classes have been scheduled yet."}
                                </div>
                              )}
                            </section>
                          ) : null}

                          {adminWorkspaceTab === "mappings" ? (
                            <section className="admin-panel">
                              <div className="admin-panel-head">
                                <div>
                                  <h4>Student ↔ educator mappings</h4>
                                  <p>{mappedRoster.length} live-class and {adminRoster.mappings.length} Accounts roster pairings.</p>
                                </div>
                              </div>

                              <div className="admin-table-toolbar admin-mapping-search">
                                <label className="admin-filter-field admin-filter-field--search">
                                  <span>Search mappings</span>
                                  <input
                                    type="search"
                                    value={adminRosterMappingSearch}
                                    onChange={(event) => setAdminRosterMappingSearch(event.target.value)}
                                    placeholder="Student, educator, Account ID, phone, or CLT ID..."
                                    aria-label="Search mappings"
                                  />
                                </label>
                                {adminRosterMappingSearch ? (
                                  <button className="admin-btn admin-btn--ghost" type="button" onClick={() => setAdminRosterMappingSearch("")}>Clear search</button>
                                ) : (
                                  <span className="admin-mapping-search-hint">Search filters both lists as you type</span>
                                )}
                              </div>

                              <div className="admin-section-block">
                                <div className="admin-block-head">
                                  <h5>Live-class mappings</h5>
                                  <span className="admin-count-pill">{adminRosterMappingQuery ? `${adminFilteredLiveMappings.length} of ${mappedRoster.length}` : mappedRoster.length}</span>
                                </div>
                                {mappedRoster.length ? (
                                  adminFilteredLiveMappings.length ? (
                                  <div className="admin-table-wrap">
                                    <table className="admin-table admin-table--mappings">
                                      <thead>
                                        <tr>
                                          <th>S.No</th>
                                          <AdminSortHeader label="Student" column="student" sort={adminLiveMappingSort} onSort={sortAdminLiveMappings} />
                                          <AdminSortHeader label="Educator" column="teacher" sort={adminLiveMappingSort} onSort={sortAdminLiveMappings} />
                                          <AdminSortHeader label="Classes" column="classes" sort={adminLiveMappingSort} onSort={sortAdminLiveMappings} align="number" />
                                          <th className="admin-action-head">Actions</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {adminFilteredLiveMappings.map((item, index) => {
                                          const pairClasses = liveMappingClassCount(item, adminClasses);
                                          return (
                                            <tr key={`admin-mapping-${item.id}`}>
                                              <td className="admin-table-index">{index + 1}</td>
                                              <td>
                                                <div className="admin-person-cell">
                                                  <strong>{item.student?.full_name || "Unknown student"}</strong>
                                                  <small>{item.student?.phone || "No phone"}</small>
                                                </div>
                                              </td>
                                              <td>
                                                <div className="admin-person-cell">
                                                  <strong>{item.teacher?.full_name || "Unknown educator"}</strong>
                                                  <small>{item.teacher?.phone || "No phone"}</small>
                                                </div>
                                              </td>
                                              <td className="admin-table-number">{pairClasses}</td>
                                              <td>
                                                <AdminIconButton
                                                  tone="red"
                                                  label={`Remove mapping between ${item.student?.full_name || "student"} and ${item.teacher?.full_name || "educator"}`}
                                                  icon="trash"
                                                  onClick={() => handleRemoveAssignment(item.id)}
                                                />
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                  ) : (
                                    <div className="admin-empty admin-empty--small">No live-class mappings match this search.</div>
                                  )
                                ) : (
                                  <div className="admin-empty admin-empty--small">No live-class mappings yet.</div>
                                )}
                                <form className="admin-inline-form" onSubmit={handleMapAssignment}>
                                  <label htmlFor="mapStudentId">
                                    <span>Student</span>
                                    <select id="mapStudentId" value={mapStudentId} onChange={(event) => setMapStudentId(event.target.value)} required>
                                      <option value="">Select student</option>
                                      {mappingStudentChoices.map((choice) => (
                                        <option key={choice.value} value={choice.value}>{choice.label}</option>
                                      ))}
                                    </select>
                                  </label>
                                  <label htmlFor="mapTeacherId">
                                    <span>Educator</span>
                                    <select id="mapTeacherId" value={mapTeacherId} onChange={(event) => setMapTeacherId(event.target.value)} required>
                                      <option value="">Select educator</option>
                                      {mappingTeacherChoices.map((choice) => (
                                        <option key={choice.value} value={choice.value}>{choice.label}</option>
                                      ))}
                                    </select>
                                  </label>
                                  {mappingNeedsPassword ? (
                                    <label htmlFor="mapNewPassword">
                                      <span>Temporary password</span>
                                      <input
                                        id="mapNewPassword"
                                        type="password"
                                        value={mapNewPassword}
                                        onChange={(event) => setMapNewPassword(event.target.value)}
                                        minLength={6}
                                        maxLength={200}
                                        placeholder="At least 6 characters"
                                        autoComplete="new-password"
                                        required
                                      />
                                      <small>Roster-only people sign in with their Account ID (e.g. CLS-0044 / CLT-001) and this password.</small>
                                    </label>
                                  ) : null}
                                  <button className="admin-btn admin-btn--primary" type="submit">Add mapping</button>
                                </form>
                                <p className="admin-inline-message">{assignmentMessage}</p>
                              </div>

                              <div className="admin-section-block">
                                <div className="admin-block-head">
                                  <h5>Import Accounts roster mappings</h5>
                                  <span className="admin-count-pill">{adminRoster.mappings.length}</span>
                                </div>
                                <p className="admin-inline-message">
                                  Accounts already links roster students to educators (for example, Padmaja&apos;s CLT-0001 students). Import them here to make those students selectable in Classes, Schedule, and Classroom. New logins use each person&apos;s Account ID (CLS-… / CLT-…) and the temporary password below.
                                </p>
                                <form className="admin-inline-form" onSubmit={handleSyncRosterMappings}>
                                  <label htmlFor="rosterSyncPassword">
                                    <span>Temporary password for new logins</span>
                                    <input
                                      id="rosterSyncPassword"
                                      type="password"
                                      value={rosterSyncPassword}
                                      onChange={(event) => setRosterSyncPassword(event.target.value)}
                                      minLength={6}
                                      maxLength={200}
                                      placeholder="At least 6 characters"
                                      autoComplete="new-password"
                                      required
                                    />
                                  </label>
                                  <button className="admin-btn admin-btn--primary" type="submit" disabled={adminRosterSyncing}>
                                    {adminRosterSyncing ? "Importing..." : "Import roster mappings"}
                                  </button>
                                </form>
                                {rosterSyncMessage ? <p className="admin-inline-message" role="status">{rosterSyncMessage}</p> : null}
                              </div>

                              <div className="admin-section-block">
                                <div className="admin-block-head">
                                  <h5>Accounts roster mappings</h5>
                                  <span className="admin-count-pill">{adminRosterMappingQuery ? `${adminFilteredRosterMappings.length} of ${adminRoster.mappings.length}` : adminRoster.mappings.length}</span>
                                </div>
                                {adminVisibleRosterMappings.length ? (
                                  <>
                                    <div className="admin-table-wrap">
                                      <table className="admin-table admin-table--mappings">
                                        <thead>
                                          <tr>
                                            <th>S.No</th>
                                            <AdminSortHeader label="Student" column="student" sort={adminRosterMappingSort} onSort={sortAdminRosterMappings} />
                                            <AdminSortHeader label="Student ID" column="student_id" sort={adminRosterMappingSort} onSort={sortAdminRosterMappings} />
                                            <AdminSortHeader label="Educator" column="teacher" sort={adminRosterMappingSort} onSort={sortAdminRosterMappings} />
                                            <AdminSortHeader label="Educator ID" column="clt_id" sort={adminRosterMappingSort} onSort={sortAdminRosterMappings} />
                                            <AdminSortHeader label="Accounts Records" column="records" sort={adminRosterMappingSort} onSort={sortAdminRosterMappings} align="number" />
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {adminVisibleRosterMappings.map((mapping, index) => (
                                            <tr key={`accounts-mapping-${mapping.student_id || mapping.student_name}-${mapping.clt_id || mapping.teacher_name}-${index}`}>
                                              <td className="admin-table-index">{(adminRosterMappingPageSafe - 1) * ADMIN_TABLE_PAGE_SIZE + index + 1}</td>
                                              <td className="admin-cell-strong">{mapping.student_name || "Unknown student"}</td>
                                              <td>{mapping.student_id ? <code className="admin-code">{mapping.student_id}</code> : <span className="admin-cell-muted">—</span>}</td>
                                              <td className="admin-cell-strong">{mapping.teacher_name || "Unknown educator"}</td>
                                              <td>{mapping.clt_id ? <code className="admin-code">{mapping.clt_id}</code> : <span className="admin-cell-muted">—</span>}</td>
                                              <td className="admin-table-number">{Number(mapping.records) || 0}</td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                    <div className="admin-table-footer">
                                      <span>
                                        Showing {(adminRosterMappingPageSafe - 1) * ADMIN_TABLE_PAGE_SIZE + 1}–{Math.min(adminRosterMappingPageSafe * ADMIN_TABLE_PAGE_SIZE, adminFilteredRosterMappings.length)} of {adminFilteredRosterMappings.length} roster mappings
                                      </span>
                                      {adminRosterMappingPageCount > 1 ? (
                                        <div className="admin-pagination">
                                          <button className="admin-page-btn" type="button" onClick={() => setAdminRosterMappingPage(adminRosterMappingPageSafe - 1)} disabled={adminRosterMappingPageSafe <= 1}>
                                            Previous
                                          </button>
                                          {Array.from({ length: adminRosterMappingPageCount }, (_, pageIndex) => pageIndex + 1).map((pageNumber) => (
                                            <button
                                              key={pageNumber}
                                              className={`admin-page-btn${adminRosterMappingPageSafe === pageNumber ? " active" : ""}`}
                                              type="button"
                                              aria-current={adminRosterMappingPageSafe === pageNumber ? "page" : undefined}
                                              onClick={() => setAdminRosterMappingPage(pageNumber)}
                                            >
                                              {pageNumber}
                                            </button>
                                          ))}
                                          <button className="admin-page-btn" type="button" onClick={() => setAdminRosterMappingPage(adminRosterMappingPageSafe + 1)} disabled={adminRosterMappingPageSafe >= adminRosterMappingPageCount}>
                                            Next
                                          </button>
                                        </div>
                                      ) : null}
                                    </div>
                                  </>
                                ) : (
                                  <div className="admin-empty admin-empty--small">{adminRoster.mappings.length ? "No Accounts roster mappings match this search." : "No Accounts roster mappings yet."}</div>
                                )}
                                <p className="admin-mapping-note">Read-only pairings imported in the Accounts workbook. Use live-class mappings above for scheduling access.</p>
                              </div>
                            </section>
                          ) : null}

                          {adminWorkspaceTab === "approvals" ? (
                            <section className="admin-panel admin-panel--approvals admin-approvals">
                              <div className="audit-header">
                                <div>
                                  <span className="audit-eyebrow">Supervisor review desk</span>
                                  <h4>Audit approvals</h4>
                                  <p className="audit-intro">Validate new accounts before access changes are applied.</p>
                                </div>
                                <span className="audit-total">{pendingEducators.length + pendingStudents.length} open</span>
                              </div>
                              <div className="audit-summary-grid">
                                <button className={`audit-summary audit-summary--pink${auditFilter === "educators" ? " is-selected" : ""}`} type="button" onClick={() => setAuditFilter("educators")}>
                                  <strong>{pendingEducators.length}</strong><span>New educators</span>
                                </button>
                                <button className={`audit-summary audit-summary--orange${auditFilter === "students" ? " is-selected" : ""}`} type="button" onClick={() => setAuditFilter("students")}>
                                  <strong>{pendingStudents.length}</strong><span>New students</span>
                                </button>
                              </div>
                              <div className="audit-filter-row" role="tablist" aria-label="Audit request filters">
                                {[["all", "All requests"], ["educators", "Educators"], ["students", "Students"]].map(([value, label]) => (
                                  <button key={value} className={`audit-filter${auditFilter === value ? " active" : ""}`} type="button" onClick={() => setAuditFilter(value)}>{label}</button>
                                ))}
                              </div>
                              <div className="audit-request-list">
                                {auditFilter !== "passwords" && (auditFilter === "all" || auditFilter === "educators") ? pendingEducators.map((user) => (
                                  <div className="audit-request audit-request--educator" key={`educator-${user.id}`}>
                                    <div className="audit-request-icon">ED</div>
                                    <div className="audit-request-body"><strong>{user.full_name}</strong><span>Educator account · {user.phone}</span><small>Requested {new Date(user.created_at).toLocaleString()}</small></div>
                                    <div className="audit-request-actions">
                                      <button className="admin-btn admin-btn--success admin-btn--small" type="button" onClick={() => handleRowApproveUser(user.phone)}>Approve</button>
                                      <button className="admin-btn admin-btn--danger admin-btn--small" type="button" onClick={() => handleRowDenyUser(user.phone)}>Decline</button>
                                    </div>
                                  </div>
                                )) : null}
                                {(auditFilter === "all" || auditFilter === "students") ? pendingStudents.map((user) => (
                                  <div className="audit-request audit-request--student" key={`student-${user.id}`}>
                                    <div className="audit-request-icon">ST</div>
                                    <div className="audit-request-body"><strong>{user.full_name}</strong><span>Student account · {user.phone}</span><small>Requested {new Date(user.created_at).toLocaleString()}</small></div>
                                    <div className="audit-request-actions">
                                      <button className="admin-btn admin-btn--success admin-btn--small" type="button" onClick={() => handleRowApproveUser(user.phone)}>Approve</button>
                                      <button className="admin-btn admin-btn--danger admin-btn--small" type="button" onClick={() => handleRowDenyUser(user.phone)}>Decline</button>
                                    </div>
                                  </div>
                                )) : null}
                                {((auditFilter === "educators" && !pendingEducators.length) || (auditFilter === "students" && !pendingStudents.length) || (auditFilter === "all" && !pendingEducators.length && !pendingStudents.length)) ? <p className="audit-empty">Everything is reviewed. New account requests will appear here after the next refresh.</p> : null}
                              </div>
                              <button className="admin-btn admin-btn--primary audit-refresh" type="button" onClick={handleAdminListUsers} disabled={adminUsersLoading}>Refresh audit queue</button>
                            </section>
                          ) : null}

                          {adminWorkspaceTab === "push" ? (
                            <AdminPushCenter
                              apiBaseUrl={apiBaseUrl}
                              sessionToken={pushSessionToken}
                              currentUser={currentUser}
                            />
                          ) : null}

                          {adminWorkspaceTab === "requests" ? (
                            <section className="admin-panel admin-panel--requests admin-requests-embed">
                              <div className="admin-request-access">
                                <div className="admin-request-access-copy">
                                  <span className="admin-request-access-icon" aria-hidden="true">
                                    <ShieldCheck size={18} />
                                  </span>
                                  <div>
                                    <strong>Review desk access</strong>
                                    <p>Approvals and declines require a verified admin or supervisor password.</p>
                                  </div>
                                </div>
                                <label htmlFor="adminRequestsPassword">
                                  Admin / supervisor password
                                  <input
                                    id="adminRequestsPassword"
                                    type="password"
                                    placeholder="Enter your current password"
                                    value={adminPassword}
                                    onChange={(event) => setAdminPassword(event.target.value)}
                                  />
                                </label>
                              </div>
                              {adminActionMessage && adminActionMessage !== "Admin actions require password verification." && !adminActionMessage.startsWith("User list generated") ? (
                                <p className="admin-request-feedback" role="status">{adminActionMessage}</p>
                              ) : null}
                              {renderRequestsDesk()}
                            </section>
                          ) : null}

                          {adminWorkspaceTab === "tools" ? (
                            <section className="admin-panel admin-panel--tools">
                              <div className="admin-tools-grid">
                                <article className="admin-tool-card">
                                  <h4>Admin verification</h4>
                                  <p>{adminActionMessage}</p>
                                  <p className="admin-tool-meta">{`Admin approval contact: ${approvalContacts.admin.phone} / ${approvalContacts.admin.email}`}</p>
                                  <p className="admin-tool-meta">{`Supervisor approval contact: ${approvalContacts.supervisor.phone} / ${approvalContacts.supervisor.email}`}</p>
                                  <label htmlFor="adminPassword">Admin / Supervisor Password</label>
                                  <input
                                    id="adminPassword"
                                    name="adminPassword"
                                    type="password"
                                    placeholder="Enter your current password"
                                    value={adminPassword}
                                    onChange={(event) => setAdminPassword(event.target.value)}
                                  />
                                  <button className="admin-btn admin-btn--primary admin-tool-btn" type="button" onClick={handleAdminListUsers} disabled={adminUsersLoading}>
                                    {adminUsersLoading ? "Loading users..." : "Load / Refresh Users"}
                                  </button>
                                </article>

                                <article className="admin-tool-card">
                                  <h4>Schedule Junnu</h4>
                                  <p>{meetingMessage}</p>
                                  <button className="admin-btn admin-btn--primary admin-tool-btn" type="button" onClick={() => navigatePortalView("schedule")}>
                                    Open schedule page
                                  </button>
                                  {(classPack.sessions || []).filter((item) => item.meeting_id).length ? (
                                    <div className="admin-tool-sessions">
                                      {classPack.sessions.filter((item) => item.meeting_id).map((item) => (
                                        <div className="admin-user-row" key={item.id}>
                                          <strong>{formatMeetingModeLabel(item.mode_label || item.kind || "o2o")}: {item.subject}</strong>
                                          <p>{formatClassWhen(item.starts_at)}</p>
                                          <p>{sessionPeopleLabel(item)}</p>
                                          <SessionJoinControls session={item} onJoin={joinScheduledClass} role={currentUserRole} now={nowTick} />
                                        </div>
                                      ))}
                                    </div>
                                  ) : null}
                                </article>

                                <article className="admin-tool-card admin-tool-card--wide">
                                  <h4>Create New User</h4>
                                  <form className="admin-tool-form admin-tool-form--grid" onSubmit={handleAdminCreateUser}>
                                    <label htmlFor="adminCreateName">Full Name
                                      <input id="adminCreateName" name="fullName" type="text" placeholder="Enter full name" required />
                                    </label>
                                    <label htmlFor="adminCreatePhone">Phone
                                      <input id="adminCreatePhone" name="phone" type="tel" placeholder="Enter phone number" required />
                                    </label>
                                    <label htmlFor="adminCreatePassword">Password
                                      <input id="adminCreatePassword" name="password" type="text" placeholder="Set temporary password" required />
                                    </label>
                                    <label htmlFor="adminCreateRole">Role
                                      <select id="adminCreateRole" name="role" defaultValue="student">
                                        <option value="student">student</option>
                                        <option value="teacher">educator</option>
                                        <option value="admin">admin</option>
                                        <option value="supervisor">supervisor</option>
                                      </select>
                                    </label>
                                    <button className="admin-btn admin-btn--primary" type="submit">Create User</button>
                                  </form>
                                </article>

                                <article className="admin-tool-card">
                                  <h4>Approve User</h4>
                                  <form className="admin-tool-form" onSubmit={handleAdminApproveUser}>
                                    <label htmlFor="adminUnlockPhone">Phone
                                      <input id="adminUnlockPhone" name="phone" type="tel" placeholder="Enter phone to approve" required />
                                    </label>
                                    <button className="admin-btn admin-btn--success" type="submit">Approve</button>
                                  </form>
                                </article>

                                <article className="admin-tool-card">
                                  <h4>Reset User Password</h4>
                                  <form className="admin-tool-form" onSubmit={handleAdminResetPassword}>
                                    <label htmlFor="adminResetPhone">Phone
                                      <input id="adminResetPhone" name="phone" type="tel" placeholder="Enter phone" required />
                                    </label>
                                    <label htmlFor="adminResetPassword">New Password
                                      <input id="adminResetPassword" name="newPassword" type="text" placeholder="Enter new password" required />
                                    </label>
                                    <button className="admin-btn admin-btn--danger" type="submit">Reset Password</button>
                                  </form>
                                </article>
                              </div>
                            </section>
                          ) : null}

                          {adminWorkspaceTab === "accounts" ? (
                            <div className="admin-accounts-embed">
                              <AccountsPage
                                key={adminAccountsRefreshKey}
                                apiBaseUrl={apiBaseUrl}
                                currentUser={currentUser}
                              />
                            </div>
                          ) : null}
                        </>
                      )}
                    </main>
                  </div>
                </section>
              ) : null}
            </div>

            {showStudentSupportContent ? (
            <div className={`portal-copy${isStudentLoginView ? " student-login-copy" : ""}${isStudentWorkspaceView ? " student-workspace-copy" : ""}`}>
              {activePortalRole === "student" ? (
                <>
                  <div className="copy-card">
                    <p className="section-kicker">Student portal access</p>
                    {isStudentLoginView ? (
                      <>
                        <h3 className="student-copy-title">A cleaner student workspace for classes, fees, and updates.</h3>
                        <p className="student-copy-text">Sign in once to reach your live lessons, fee status, upcoming sessions, and parent-friendly visibility from the same page.</p>
                        <div className="student-copy-stat-grid">
                          <div className="student-copy-stat">
                            <strong>1 tap</strong>
                            <span>to open class links</span>
                          </div>
                          <div className="student-copy-stat">
                            <strong>24/7</strong>
                            <span>dashboard access</span>
                          </div>
                          <div className="student-copy-stat">
                            <strong>1 place</strong>
                            <span>for student and parent updates</span>
                          </div>
                        </div>
                      </>
                    ) : isStudentWorkspaceView ? (
                      <>
                        <h3 className="student-copy-title">Your student dashboard is now easier to scan on desktop.</h3>
                        <p className="student-copy-text">The larger workspace keeps your next class, fee reminder, and live access visible without squeezing everything into a tiny phone-sized area.</p>
                        <div className="student-copy-stat-grid">
                          <div className="student-copy-stat">
                            <strong>Live now</strong>
                            <span>Open scheduled sessions faster</span>
                          </div>
                          <div className="student-copy-stat">
                            <strong>Fee ready</strong>
                            <span>See dues and validity at a glance</span>
                          </div>
                          <div className="student-copy-stat">
                            <strong>Clear view</strong>
                            <span>Desktop-friendly dashboard spacing</span>
                          </div>
                        </div>
                      </>
                    ) : (
                      <ul className="check-list">
                        <li>Sign in with your registered username or phone number</li>
                        <li>Open live classes from one student dashboard</li>
                        <li>Check fee status and upcoming class updates quickly</li>
                        <li>Use one account for both student and parent visibility</li>
                      </ul>
                    )}
                  </div>
                  <div className="copy-card">
                    <p className="section-kicker">Before class starts</p>
                    {isStudentLoginView ? (
                      <div className="student-prep-list">
                        <div className="student-prep-item">
                          <strong>01</strong>
                          <span>Keep Zoom or Webex ready before lesson time.</span>
                        </div>
                        <div className="student-prep-item">
                          <strong>02</strong>
                          <span>Use the approved phone number or username shared during registration.</span>
                        </div>
                        <div className="student-prep-item">
                          <strong>03</strong>
                          <span>Contact support quickly if your phone number or password changes.</span>
                        </div>
                        <div className="student-prep-item">
                          <strong>04</strong>
                          <span>Request a callback if you need help joining your first class.</span>
                        </div>
                      </div>
                    ) : isStudentWorkspaceView ? (
                      <div className="student-prep-list">
                        <div className="student-prep-item">
                          <strong>01</strong>
                          <span>Use Home to review your next class and fee details.</span>
                        </div>
                        <div className="student-prep-item">
                          <strong>02</strong>
                          <span>Use Live to open Zoom or Webex sessions when class starts.</span>
                        </div>
                        <div className="student-prep-item">
                          <strong>03</strong>
                          <span>Sign out from the workspace header whenever you finish.</span>
                        </div>
                        <div className="student-prep-item">
                          <strong>04</strong>
                          <span>Ask support for help if class links or account details change.</span>
                        </div>
                      </div>
                    ) : (
                      <ul className="check-list">
                        <li>Keep your Zoom or Webex app ready before lesson time</li>
                        <li>Use the approved account details shared during registration</li>
                        <li>Contact support if your password or phone number has changed</li>
                        <li>Ask for a callback if you need help joining your first class</li>
                      </ul>
                    )}
                  </div>
                </>
              ) : isAccountsPortal ? (
                <>
                  <div className="copy-card">
                    <p className="section-kicker">Eligible roles</p>
                    <ul className="check-list">
                      <li>Dedicated accounts users can open monthly financial reports</li>
                      <li>Supervisor can open Student, Educator, and Accounts from one sign-in</li>
                      <li>Student and educator accounts cannot view accounts data</li>
                      <li>Workbook imports and report checks stay inside this protected route</li>
                    </ul>
                  </div>
                  <div className="copy-card">
                    <p className="section-kicker">What is inside</p>
                    <ul className="check-list">
                      <li>Month-wise student account rows</li>
                      <li>Teacher payout summaries</li>
                      <li>Fees, tutor payment, and profit totals</li>
                      <li>Excel-to-PostgreSQL import controls</li>
                    </ul>
                  </div>
                </>
              ) : (
                <>
                  <div className="copy-card">
                    <p className="section-kicker">Security features</p>
                    <ul className="check-list">
                      <li>Protected member-only pages</li>
                      <li>Secure login system</li>
                      <li>Restricted access for unapproved users</li>
                      <li>Role-based access control</li>
                    </ul>
                  </div>
                  <div className="copy-card">
                    <p className="section-kicker">Admin-ready architecture</p>
                    <ul className="check-list">
                      <li>Manage students and approvals</li>
                      <li>Schedule classes and manage sessions</li>
                      <li>Secure class joining from dashboard</li>
                      <li>Fee reminders and basic reporting</li>
                    </ul>
                  </div>
                </>
              )}
            </div>
            ) : null}
          </div>
        </section>
        ) : null}

        {showAccountsDashboard ? <AccountsPage apiBaseUrl={apiBaseUrl} currentUser={currentUser} /> : null}
          </>
        )}
      </main>
      {editingAccount ? (
        <AdminAccountEditModal
          key={editingAccount.key}
          person={editingAccount}
          onClose={() => setEditingAccount(null)}
          onSave={handleAdminUpdateAccount}
        />
      ) : null}
      {addAccountRole ? (
        <AdminAddAccountModal
          key={`add-${addAccountRole}`}
          initialRole={addAccountRole}
          onClose={() => setAddAccountRole(null)}
          onSave={handleAdminAddAccount}
        />
      ) : null}
      {offboardingPerson ? (
        <AdminOffboardModal
          key={`offboard-${offboardingPerson.key}`}
          person={offboardingPerson}
          busy={offboardBusy}
          error={offboardError}
          onClose={() => {
            if (!offboardBusy) {
              setOffboardingPerson(null);
              setOffboardError("");
            }
          }}
          onConfirm={handleOffboardPerson}
        />
      ) : null}
    </div>
  );
}

export default App;
