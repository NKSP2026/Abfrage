// Einsatzabfrage V20 – dynamischer Entscheidungsbaum mit permanenter Aktionsleiste
import { startupDefaults } from "./startup-data.js?v=20260920v40";
import { anonymous, read, authState, push, pushPublic } from "./firebase-rest.js?v=20260921v70";
import { KEMLER_MEANINGS, UN_DANGEROUS_GOODS, GHS_SYMBOLS, ADR_LABELS, TRANSPORT_TYPES } from "./hazmat-data.js?v=20260920v2";

const $ = id => document.getElementById(id);
let currentQuestion = null;
const mainCategories = [
  ["medizin", "🚑 Rettungsdienst"],
  ["brand", "🔥 Feuerwehr"],
  ["thl", "🚗 Verkehrsunfall"],
  ["thl", "🌊 Wasserunfall"],
  ["grossschaden", "🚨 Großschaden"]
];

const medicalInitialQuestions = [
  {id:"med_wem",text:"Geht es um Sie oder um jemand anderen?",type:"choice",order:10,options:["Fremdanrufer (Erwachsen)","Ist selbst der einzige Patient","Fremdanrufer (Kind)"]},
  {id:"med_personen",text:"Wie viele Personen sind betroffen?",type:"choice",order:20,options:["1","2–9","Mehr als 9 / MANV"]},
  {id:"med_anzahl_genau",text:"Wie viele Personen sind tatsächlich verletzt oder erkrankt?",type:"number",order:21,placeholder:"Genaue Anzahl …",whenQuestion:"med_personen",whenValue:"2–9"},
  {id:"med_spricht",text:"Kann der Patient sprechen?",type:"choice",order:30,options:["Ja","Nein","Unsicher (kann nicht beurteilt werden)","Unbekannter (kein Kontakt / keine Angabe möglich)"]},
  {id:"med_demografie",text:"Wie alt ist der Patient?",type:"demographics",order:40,fields:{ageLabel:"Alter in Jahren",birthdateLabel:"Geburtsdatum",genderLabel:"Geschlecht",genderOptions:["Männlich","Weiblich","Divers","Unbekannt"]}},
  {id:"med_grund",text:"Sagen Sie mir bitte den genauen Grund Ihres Anrufes!",type:"choice",order:50,options:["Allergie / Anaphylaxie","Atemstörung","Bauchschmerzen","Bewusstseinsstörung / Wesensveränderung","Blutungen","Brustschmerzen","Erkrankung / medizinische Hilfeleistung","Geburt / Schwangerschaft","Gefühlsstörung / Lähmung / Sprache / Sehstörung","Herzrhythmusstörungen","Hitze- / Kälteprobleme","Kollaps / Kreislaufstörung","Kopfschmerzen","Krampfanfall","Psychische Erkrankung / Suizid","Sonstige Schmerzen","Unklares Geschehen","Vergiftung","Verletzung","Arbeits- / Betriebs- / Schulunfall"]}
];
const medicalFinalQuestions = [
  {id:"med_zugang",text:"Ist die Person frei zugänglich?",type:"choice",order:99990,options:["Ja","Nein","Unsicher (kann nicht beurteilt werden)","Unbekannter (kein Kontakt / keine Angabe möglich)"]},
  {id:"med_zugang_grund",text:"Warum ist die Person nicht frei zugänglich?",type:"choice",order:99991,options:["Verschlossene Wohnung / Türöffnung erforderlich","Eingeklemmt / eingeschlossen","Verschüttet / eingestürzt","Auf Dach / Balkon / Höhe","In Fahrzeug / Aufzug eingeschlossen","Unzugängliches Gelände / schwer erreichbar","Gefahrenbereich / Einsatzstelle nicht sicher","Sonstiger Zugangshinderungsgrund","Unbekannt"],whenQuestion:"med_zugang",whenValue:"Nein"}
];

const yesNoUnclearOptions=["Ja","Nein","Unsicher (kann nicht beurteilt werden)","Unbekannter (kein Kontakt / keine Angabe möglich)"];

const firefighterCommonQuestions = [
  {id:"fw_common_personen",text:"Sind Personen betroffen, verletzt oder gefährdet?",type:"choice",order:9001,options:["Ja","Nein","Unklar"]},
  {id:"fw_common_anzahl",text:"Wie viele Personen sind ungefähr betroffen?",type:"number",order:9002,placeholder:"Anzahl …",whenAny:[{questionId:"fw_common_personen",value:"Ja"},{questionId:"fw_common_personen",value:"Unklar"}]},
  {id:"fw_common_gefahr",text:"Besteht eine unmittelbare Gefahr für Personen oder Einsatzkräfte?",type:"choice",order:9003,options:["Ja","Nein","Unklar"]},
  {id:"fw_common_zugang",text:"Ist die Einsatzstelle für Einsatzkräfte sicher erreichbar?",type:"choice",order:9004,options:["Ja","Nein","Unklar"]},
  {id:"fw_common_vorort",text:"Sind bereits andere Einsatzkräfte vor Ort oder informiert?",type:"choice",order:9005,options:["Nein","Rettungsdienst","Polizei","Weitere Feuerwehrkräfte","Mehrere","Unklar"]},
  {id:"fw_common_verlauf",text:"Verändert sich die Lage weiter oder besteht eine Ausbreitungsgefahr?",type:"choice",order:9006,options:["Ja","Nein","Unklar"]},
  {id:"fw_common_weitere",text:"Gibt es noch eine weitere wichtige Information für die Einsatzkräfte?",type:"text",order:9007,placeholder:"Weitere wichtige Angaben …",allowEmpty:true}
];

function firefighterQuestions(){
  const branch=String(answers.fw_schadensfall||"");
  const all=Object.values(data.catalog?.brand||{})
    .filter(q=>q?.id&&q?.text&&q.fwBranch&&q.id!=="fw_schadensfall"&&q.whenQuestion==="fw_schadensfall"&&String(q.whenValue)===branch)
    .sort((a,b)=>(Number(a.order)||999999)-(Number(b.order)||999999));

  // Feuerwehr soll eine kurze, lagebezogene Abfrage erhalten: maximal
  // 14 Fragen insgesamt (inkl. Schadensfall), mindestens 12 als Ziel.
  // Bei kleinen Zweigen werden nur die fehlenden Fragen mit allgemeinen,
  // einsatzrelevanten Angaben ergänzt.
  const selected=all.slice(0,13);
  const needed=Math.max(0,12-selected.length); // + Schadensfall = 13 Ziel; bei bedingten Folgefragen bleiben 12–14 realistisch
  if(needed>0) selected.push(...firefighterCommonQuestions.slice(0,needed));
  return [data.catalog?.brand?.fw_schadensfall,...selected].filter(Boolean);
}

const injurySupplementQuestions = {
  "verletzung_v49_mechanismus": {
    "id": "verletzung_v49_mechanismus",
    "text": "Wie kam es zu der Verletzung?",
    "type": "choice",
    "order": 9670,
    "options": [
      "Anprall gegen festes Hindernis",
      "Blitzschlag",
      "Erfrieren",
      "Hiebverletzung / Schlägerei",
      "Hohe Krafteinwirkung",
      "Kollision / Zusammenprall",
      "Hochgeschwindigkeitsverletzung",
      "Schnittverletzung",
      "Stich- / Pfählungsverletzung",
      "Stromunfall",
      "Sturz / gestürzt",
      "Sturz über 3 m / mehrere Treppenstufen",
      "Tierbisse / Tierstiche",
      "Verätzungen",
      "Verbrennung / Verbrühung",
      "Vergewaltigung / sexueller Übergriff",
      "Verkehrsunfall",
      "Sonstige mechanische Einwirkung / unklarer Mechanismus"
    ],
    "whenQuestion": "med_grund",
    "whenValue": "Verletzung"
  },
  "verletzung_v51_muster": {
    "id": "verletzung_v51_muster",
    "text": "Welche Verletzungsart wird vermutet bzw. soll genauer lokalisiert werden?",
    "type": "choice",
    "order": 9670.5,
    "options": [
      "Frakturverdacht / Knochenverletzung",
      "Luxations- / Gelenkverletzungsverdacht",
      "Prellung / Quetschung",
      "Schnitt- / Riss- / Platzwunde",
      "Stich- / Pfählungsverletzung",
      "Biss- / Stichverletzung",
      "Amputation",
      "Elektrische Verletzung / Strommarke",
      "Verbrennung / Verbrühung / Verätzung",
      "Sonstige Verletzung / unklar"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": [
      "Anprall gegen festes Hindernis",
      "Blitzschlag",
      "Erfrieren",
      "Hiebverletzung / Schlägerei",
      "Hohe Krafteinwirkung",
      "Kollision / Zusammenprall",
      "Hochgeschwindigkeitsverletzung",
      "Schnittverletzung",
      "Stich- / Pfählungsverletzung",
      "Stromunfall",
      "Sturz / gestürzt",
      "Sturz über 3 m / mehrere Treppenstufen",
      "Tierbisse / Tierstiche",
      "Vergewaltigung / sexueller Übergriff",
      "Verkehrsunfall",
      "Verbrennung / Verbrühung",
      "Verätzungen",
      "Sonstige mechanische Einwirkung / unklarer Mechanismus"
    ]
  },
  "verletzung_v49_lokalisation": {
    "id": "verletzung_v49_lokalisation",
    "text": "Wo befindet sich die Verletzung hauptsächlich?",
    "type": "choice",
    "order": 9671,
    "skipWhenQuestion": "verletzung_v51_koerperkarte",
    "skipWhenValue": "*",
    "options": [
      "Kopf / Gesicht",
      "Hals",
      "Brustkorb",
      "Bauch / Becken",
      "Rücken / Wirbelsäule",
      "Arm / Hand",
      "Bein / Fuß",
      "Mehrere Körperregionen",
      "Unbekannt"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": [
      "Anprall gegen festes Hindernis",
      "Blitzschlag",
      "Erfrieren",
      "Hiebverletzung / Schlägerei",
      "Hohe Krafteinwirkung",
      "Kollision / Zusammenprall",
      "Hochgeschwindigkeitsverletzung",
      "Schnittverletzung",
      "Sturz / gestürzt",
      "Sonstige mechanische Einwirkung / unklarer Mechanismus"
    ]
  },
  "verletzung_v49_tierart": {
    "id": "verletzung_v49_tierart",
    "text": "Um welches Tier handelt es sich?",
    "type": "choice",
    "order": 9672,
    "options": [
      "Hund",
      "Katze",
      "Pferd / Großtier",
      "Nutztier",
      "Wildtier",
      "Insekt / Wespe / Biene",
      "Reptil / Schlange",
      "Sonstiges Tier",
      "Unbekannt"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Tierbisse / Tierstiche"
  },
  "verletzung_v49_tierort": {
    "id": "verletzung_v49_tierort",
    "text": "Wo wurde die Person durch das Tier verletzt?",
    "type": "choice",
    "order": 9673,
    "options": [
      "Kopf / Gesicht / Hals",
      "Brust / Bauch",
      "Arm / Hand",
      "Bein / Fuß",
      "Mehrere Körperregionen",
      "Unbekannt"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Tierbisse / Tierstiche"
  },
  "verletzung_v49_tiergefahr": {
    "id": "verletzung_v49_tiergefahr",
    "text": "Ist das Tier noch vor Ort und stellt es eine Gefahr für Patient oder Einsatzkräfte dar?",
    "type": "choice",
    "order": 9674,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Tierbisse / Tierstiche"
  },
  "verletzung_v49_stromart": {
    "id": "verletzung_v49_stromart",
    "text": "Um welche Stromart bzw. Stromquelle handelt es sich?",
    "type": "choice",
    "order": 9672,
    "options": [
      "Hochspannung",
      "Niederspannung / Haushaltsstrom",
      "Bahn / Oberleitung",
      "Industrieanlage / unbekannte Spannung",
      "Fahrzeug / Hochvoltsystem",
      "Unbekannt"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Stromunfall"
  },
  "verletzung_v49_stromfrei": {
    "id": "verletzung_v49_stromfrei",
    "text": "Ist die Stromquelle sicher abgeschaltet und besteht kein weiterer Stromkontakt?",
    "type": "choice",
    "order": 9673,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Stromunfall"
  },
  "verletzung_v49_stromverbrennung": {
    "id": "verletzung_v49_stromverbrennung",
    "text": "Bestehen sichtbare Strommarken oder Verbrennungen?",
    "type": "choice",
    "order": 9674,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Stromunfall"
  },
  "verletzung_v49_taeter": {
    "id": "verletzung_v49_taeter",
    "text": "Ist der mögliche Täter noch vor Ort?",
    "type": "choice",
    "order": 9672,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Vergewaltigung / sexueller Übergriff"
  },
  "verletzung_v49_einvernehmlich": {
    "id": "verletzung_v49_einvernehmlich",
    "text": "Kann sicher gesagt werden, dass der sexuelle Kontakt nicht einvernehmlich war oder die Person dazu gezwungen wurde?",
    "type": "choice",
    "order": 9673,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Vergewaltigung / sexueller Übergriff"
  },
  "verletzung_v49_sexverletzung": {
    "id": "verletzung_v49_sexverletzung",
    "text": "Sind Verletzungen zurückgeblieben oder bestehen aktuell Blutungen, starke Schmerzen oder andere akute Beschwerden?",
    "type": "choice",
    "order": 9674,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Vergewaltigung / sexueller Übergriff"
  },
  "verletzung_v49_vuenergie": {
    "id": "verletzung_v49_vuenergie",
    "text": "Welche besondere Unfallmechanik liegt vor?",
    "type": "choice",
    "order": 9672,
    "options": [
      "Hohe Geschwindigkeit",
      "Überschlag",
      "Frontal-/Seitenkollision",
      "Fußgänger / Radfahrer angefahren",
      "Person aus Fahrzeug geschleudert",
      "Eingeklemmt / eingeschlossen",
      "Keine besondere Mechanik bekannt",
      "Unbekannt"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Verkehrsunfall"
  },
  "verletzung_v49_vueingeklemmt": {
    "id": "verletzung_v49_vueingeklemmt",
    "text": "Ist eine Person eingeklemmt oder im Fahrzeug eingeschlossen?",
    "type": "choice",
    "order": 9673,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Verkehrsunfall"
  },
  "verletzung_v49_exposition": {
    "id": "verletzung_v49_exposition",
    "text": "Welche Art der Verletzung liegt vor?",
    "type": "choice",
    "order": 9672,
    "options": [
      "Thermische Verbrennung",
      "Verbrühung",
      "Chemische Verätzung",
      "Rauch / heiße Dämpfe eingeatmet",
      "Unbekannt"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": [
      "Verbrennung / Verbrühung",
      "Verätzungen"
    ]
  },
  "verletzung_v49_expositionsquelle": {
    "id": "verletzung_v49_expositionsquelle",
    "text": "Ist die Gefahrenquelle noch vorhanden oder besteht weitere Expositionsgefahr?",
    "type": "choice",
    "order": 9673,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": [
      "Verbrennung / Verbrühung",
      "Verätzungen"
    ]
  },
  "verletzung_v49_stichort": {
    "id": "verletzung_v49_stichort",
    "text": "Wo befindet sich die Stich-/Pfählungsverletzung?",
    "type": "choice",
    "order": 9672,
    "options": [
      "Kopf / Hals",
      "Brustkorb",
      "Bauch / Becken",
      "Rücken",
      "Arm / Hand",
      "Bein / Fuß",
      "Unbekannt"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Stich- / Pfählungsverletzung"
  },
  "verletzung_v49_sturzhoehe": {
    "id": "verletzung_v49_sturzhoehe",
    "text": "Aus welcher Höhe bzw. über wie viele Treppenstufen erfolgte der Sturz?",
    "type": "choice",
    "order": 9672,
    "options": [
      "Unter 1 m",
      "1–3 m",
      "Über 3 m",
      "Mehrere Treppenstufen",
      "Unbekannt"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Sturz über 3 m / mehrere Treppenstufen"
  },
  "verletzung_v49_blutung": {
    "id": "verletzung_v49_blutung",
    "text": "Besteht eine starke oder nicht kontrollierbare Blutung?",
    "type": "choice",
    "order": 9680,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "*"
  },
  "verletzung_v49_atmung": {
    "id": "verletzung_v49_atmung",
    "text": "Bestehen aktuell Atemprobleme oder eine zunehmende Atemnot?",
    "type": "choice",
    "order": 9681,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "*"
  },
  "verletzung_v49_bewusstsein": {
    "id": "verletzung_v49_bewusstsein",
    "text": "Ist die Person wach und ansprechbar?",
    "type": "choice",
    "order": 9682,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "*"
  },
  "verletzung_v49_schmerz": {
    "id": "verletzung_v49_schmerz",
    "text": "Bestehen starke oder zunehmende Schmerzen?",
    "type": "choice",
    "order": 9683,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "*"
  },
  "verletzung_v49_weitere": {
    "id": "verletzung_v49_weitere",
    "text": "Sind weitere Verletzungen, Beschwerden oder auffällige Symptome vorhanden?",
    "type": "choice",
    "order": 9684,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "*"
  },
  "verletzung_v49_zugang": {
    "id": "verletzung_v49_zugang",
    "text": "Ist die Person frei zugänglich?",
    "type": "choice",
    "order": 9690,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "*"
  },
  "verletzung_v49_zugang_grund": {
    "id": "verletzung_v49_zugang_grund",
    "text": "Warum ist der Patient nicht frei zugänglich?",
    "type": "choice",
    "order": 9691,
    "options": [
      "Abgestürzt",
      "Eingeklemmt",
      "Verschlossene Wohnung / Türöffnung erforderlich",
      "Verschüttet / eingestürzt",
      "Auf Dach / Balkon / Höhe",
      "In Fahrzeug / Aufzug eingeschlossen",
      "Unzugängliches Gelände / schwer erreichbar",
      "Gefahrenbereich / Einsatzstelle nicht sicher",
      "Sonstiger Zugangshinderungsgrund",
      "Unbekannt"
    ],
    "whenQuestion": "verletzung_v49_zugang",
    "whenValue": "Nein"
  },
  "verletzung_v49_allergie": {
    "id": "verletzung_v49_allergie",
    "text": "Bestehen nach Tierbiss/-stich aktuell Atemprobleme, Schwellungen, Kreislaufprobleme oder eine andere allergische Reaktion?",
    "type": "choice",
    "order": 9685,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Tierbisse / Tierstiche"
  },
  "verletzung_v49_stromsymptome": {
    "id": "verletzung_v49_stromsymptome",
    "text": "Bestehen nach dem Stromunfall Bewusstseinsstörung, Herzbeschwerden, Krampfanfall oder andere auffällige Beschwerden?",
    "type": "choice",
    "order": 9685,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Stromunfall"
  },
  "verletzung_v49_vublutung": {
    "id": "verletzung_v49_vublutung",
    "text": "Gibt es neben der Unfallmechanik sichtbare Verletzungen oder Beschwerden, die besonders beachtet werden müssen?",
    "type": "choice",
    "order": 9685,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Verkehrsunfall"
  },
  "verletzung_v49_sexakut": {
    "id": "verletzung_v49_sexakut",
    "text": "Bestehen aktuell starke Blutungen, Bewusstseinsstörungen, Atemprobleme oder andere akute Beschwerden?",
    "type": "choice",
    "order": 9685,
    "options": [
      "Ja",
      "Nein",
      "Unsicher (kann nicht beurteilt werden)",
      "Unbekannter (kein Kontakt / keine Angabe möglich)"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": "Vergewaltigung / sexueller Übergriff"
  },
  "verletzung_v49_expositionsbereich": {
    "id": "verletzung_v49_expositionsbereich",
    "text": "Welche Körperregion ist hauptsächlich betroffen?",
    "type": "choice",
    "order": 9686,
    "options": [
      "Gesicht / Augen",
      "Atemwege / Brustkorb",
      "Arme / Hände",
      "Beine / Füße",
      "Bauch / Rücken",
      "Großflächig / mehrere Körperregionen",
      "Unbekannt"
    ],
    "whenQuestion": "verletzung_v49_mechanismus",
    "whenValue": [
      "Verbrennung / Verbrühung",
      "Verätzungen"
    ]
  },
  "verletzung_v51_koerperkarte": {
    "id": "verletzung_v51_koerperkarte",
    "text": "Wo befindet sich die vermutete Verletzung? Bitte direkt am Körperschema markieren.",
    "type": "injurymap",
    "order": 9686.5,
    "whenQuestion": "verletzung_v51_muster",
    "whenValue": [
      "Frakturverdacht / Knochenverletzung",
      "Luxations- / Gelenkverletzungsverdacht",
      "Prellung / Quetschung",
      "Schnitt- / Riss- / Platzwunde",
      "Stich- / Pfählungsverletzung",
      "Biss- / Stichverletzung",
      "Elektrische Verletzung / Strommarke",
      "Verbrennung / Verbrühung / Verätzung",
      "Sonstige Verletzung / unklar"
    ]
  },
};

function normalizeChoiceOptions(q){
  if(!q || q.type!=="choice" || !Array.isArray(q.options)) return q;
  const vals=q.options.map(v=>String(v).trim().toLowerCase());
  const isPlainYesNo=vals.length===2 && vals.includes("ja") && vals.includes("nein");
  const hasUnclear=vals.some(v=>v.startsWith("unsicher"));
  const hasUnknown=vals.some(v=>v.startsWith("unbekannt"));
  if(isPlainYesNo || (hasUnclear && hasUnknown && vals.length<=4)) q={...q,options:[...yesNoUnclearOptions]};
  return q;
}
const elevatorQuestions = [
  {id:"aufzug_ort",text:"Ist der Aufzug über eine eindeutige Objekt-/Gebäudebezeichnung identifizierbar?",type:"choice",options:["Ja – eindeutig","Teilweise","Nein / unklar"]},
  {id:"aufzug_personen",text:"Wie viele Personen befinden sich im Aufzug?",type:"choice",options:["1 Person","2–5 Personen","Mehr als 5 Personen","Unklar"]},
  {id:"aufzug_dauer",text:"Wie lange besteht die Störung ungefähr?",type:"choice",options:["Unter 10 Minuten","10–30 Minuten","Über 30 Minuten","Unklar"]},
  {id:"aufzug_position",text:"Wo befindet sich die Aufzugskabine?",type:"choice",options:["Zwischen zwei Etagen","An einer Etage","Unklar"]},
  {id:"aufzug_tueren",text:"Wie ist der Zustand der Aufzugstüren?",type:"choice",options:["Geschlossen","Teilweise geöffnet","Offen","Unklar"]},
  {id:"aufzug_bewegung",text:"Besteht eine gefährliche Bewegung oder Quetsch-/Absturzgefahr?",type:"choice",options:["Ja","Nein","Unklar"]},
  {id:"aufzug_gefahr",text:"Gibt es Rauch, Feuer, Wasser oder eine andere akute Gefahr?",type:"choice",options:["Ja","Nein","Unklar"]},
  {id:"aufzug_zugang",text:"Kann die Kabine von außen sicher erreicht werden?",type:"choice",options:["Ja","Nein","Unklar"]},
  {id:"aufzug_gefaehrdet",text:"Sind Personen akut gefährdet oder stark beeinträchtigt?",type:"choice",options:["Ja","Nein","Unklar"]},
  {id:"aufzug_medizin",text:"Liegt zusätzlich ein medizinischer Notfall vor?",type:"choice",options:["Ja","Nein","Unklar"]},
  {id:"aufzug_med_bewusstsein",text:"Ist eine betroffene Person bewusstlos oder nicht ansprechbar?",type:"choice",options:["Ja","Nein","Unklar"],whenQuestion:"aufzug_medizin",whenValue:"Ja"},
  {id:"aufzug_med_atmung",text:"Atmet eine betroffene Person nicht normal oder hat schwere Atemnot?",type:"choice",options:["Ja","Nein","Unklar"],whenQuestion:"aufzug_medizin",whenValue:"Ja"},
  {id:"aufzug_med_blutung",text:"Besteht eine starke oder nicht stillbare Blutung?",type:"choice",options:["Ja","Nein","Unklar"],whenQuestion:"aufzug_medizin",whenValue:"Ja"},
  {id:"aufzug_med_symptome",text:"Welche akuten Beschwerden liegen vor?",type:"choice",options:["Krampfanfall","Brustschmerzen","Starke Atemnot","Starke Schmerzen","Andere / unklar"],whenQuestion:"aufzug_medizin",whenValue:"Ja"},
  {id:"aufzug_med_krampfstatus",text:"Dauert der Krampfanfall an oder tritt er wiederholt auf?",type:"choice",options:["Ja","Nein","Unklar / nicht bekannt"],whenQuestion:"aufzug_medizin",whenValue:"Ja"}
];

const grossQuestions = [
  {id:"gs_lage",text:"Was ist die Großschadenslage?",type:"choice",order:10,options:["Viele Betroffene / MANV","Großbrand / Flächenlage","Unwetter / Naturereignis","Einsturz / Gebäudeschaden","Sonstige Großschadenslage"]},
  {id:"gs_orte",text:"Wo befindet sich die Lage?",type:"text",order:20,placeholder:"Ort / Straße / Objekt …"},
  {id:"gs_betroffene",text:"Wie viele Personen sind ungefähr betroffen?",type:"number",order:30,placeholder:"Anzahl …"},
  {id:"gs_gefahren",text:"Welche besonderen Gefahren sind bekannt? Mehrere Antworten möglich.",type:"multi",order:40,options:["Feuer / Rauch","Einsturzgefahr","Gefahrstoffe / ABC","Wasser / Überflutung","Strom / Energie","Viele Verletzte / Erkrankte","Keine bekannt / unklar"]},
  {id:"gs_weitere",text:"Was ist sonst noch wichtig?",type:"text",order:50,placeholder:"Weitere Informationen …",allowEmpty:true}
];

let category=null, mode=null, data={catalog:startupDefaults.catalog,notarzt_rules:startupDefaults.notarzt_rules||{},resource_rules:startupDefaults.resource_rules||{},suggestions:startupDefaults.suggestions||{},aao:{},einsatzstichworte:{}}, answers={}, steps=0, reaShown=false, history=[];
Object.defineProperty(window,"__NABS_ANSWERS__",{configurable:true,get:()=>answers});

function clone(x){try{return structuredClone(x);}catch{return JSON.parse(JSON.stringify(x));}}
function mergeDeep(base,incoming){
  const out=clone(base);
  if(!incoming || typeof incoming!=="object") return out;
  for(const [k,v] of Object.entries(incoming)){
    if(v && typeof v==="object" && !Array.isArray(v) && out[k] && typeof out[k]==="object" && !Array.isArray(out[k])) out[k]=mergeDeep(out[k],v);
    else out[k]=v;
  }
  return out;
}

async function loadLocalCategoryInBackground(){
  if(!category || category==="grossschaden" || category==="aufzug") return false;
  try{
    const mod=await import(`./catalog-${category}.js?v=20260917fw1`);
    data.catalog[category]=mod.catalog||{};
    render();
    if($("status")) $("status").textContent="● Abfrage aktiv · Fragenkatalog bereit";
    return true;
  }catch(e){
    console.warn("Lokaler Fragenkatalog konnte nicht nachgeladen werden.",e);
    return false;
  }
}

async function loadRemoteInBackground(){
  try{
    const a=authState().token ? authState() : await anonymous();
    if(!a?.token) return false;
    const paths=["catalog","notarzt_rules","resource_rules","suggestions","aao","einsatzstichworte"];
    const values=await Promise.all(paths.map(async path=>{
      try{
        return [path,await Promise.race([read(path),new Promise((_,rej)=>setTimeout(()=>rej(new Error("timeout")),2500))])];
      }catch(e){ console.warn("Firebase read",path,e); return [path,null]; }
    }));
    let changed=false;
    for(const [path,value] of values){
      if(value===null || value===undefined) continue;
      if(path==="catalog") {
        const version=Number(value?._meta?.schemaVersion||0);
        if(version>=4){ data.catalog=mergeDeep(data.catalog,value); changed=true; }
      } else { data[path]=mergeDeep(data[path]||{},value); changed=true; }
    }
    if(changed){ render(); if($("status")) $("status").textContent="● Abfrage aktiv · Firebase-Katalog geladen"; }
    return changed;
  }catch(e){
    console.warn("Remote-Daten nicht verfügbar – lokale Grunddaten bleiben aktiv.",e);
    return false;
  }
}

let startTime=Date.now(), durationTimer=null, remarkDraft="";
let breathTimer=null, breathSeconds=0, breathCount=0, breathRunning=false;

function title(){
  if(mode==="rd") return "🚑 Rettungsdienst";
  if(mode==="fw") return "🔥 Feuerwehr";
  if(mode==="vu") return "🚗 Verkehrsunfall";
  if(mode==="wasser") return "🌊 Wasserunfall";
  if(mode==="grossschaden") return "🚨 Großschaden";
  if(mode==="aufzug") return "🛗 Aufzugsnotruf";
  return mainCategories.find(x=>x[0]===category)?.[1] || category;
}
function matches(actual,expected){
  if(expected==="*") return Array.isArray(actual)?actual.length>0:actual!==undefined&&actual!==null&&String(actual).trim()!=="";
  if(expected===undefined||expected===null||expected==="") return true;
  const wanted=Array.isArray(expected)?expected:String(expected).split(",").map(x=>x.trim());
  if(Array.isArray(actual)) return actual.some(a=>wanted.includes(String(a)));
  return wanted.includes(String(actual));
}
function condition(c){
  if(!c) return true;
  if(c.questionId && !matches(answers[c.questionId],c.values??c.value)) return false;
  if(c.notQuestionId && matches(answers[c.notQuestionId],c.notValues??c.notValue)) return false;
  if(c.textIncludes){const t=String(answers[c.textIncludes.questionId]??"").toLowerCase();if(!(c.textIncludes.terms||[]).some(x=>t.includes(String(x).toLowerCase())))return false;}
  return true;
}
function strokeIndicated(){
  const ls=Array.isArray(answers.leitsymptom)?answers.leitsymptom.map(String):[String(answers.leitsymptom||"")];
  if(ls.includes("Neurologische Auffälligkeiten / möglicher Schlaganfall")) return true;
  const p=String(answers.problem||"").toLowerCase();
  return ["schlaganfall","sprachstörung","sprachstoerung","lähmung","laehmung","gelähmt","gelaehmt","halbseitig","einseitig","mundwinkel","gesichtslähmung","gesichtslaehmung","arm schwach","bein schwach","kraftverlust","taubheit","sehstörung","sehstoerung","doppelbilder","gesichtsfeldausfall","neurolog","nicht sprechen","verwaschene sprache","verwaschen sprechen","wortfindungsstörung","wortfindungsstoerung"].some(t=>p.includes(t));
}
function visible(q){
  // Zugang wird bei jeder medizinischen Abfrage als letzter Schritt abgefragt.
  if(category==="medizin" && ["verletzung_v49_zugang","verletzung_v49_zugang_grund"].includes(q?.id)) return false;
  if(String(q?.id||"").startsWith("stroke_")&&!strokeIndicated()) return false;
  // Die bestehenden V66-Brandfragen bleiben unverändert, erscheinen aber
  // erst, wenn im Feuerwehrbaum tatsächlich "Brand / Rauchentwicklung"
  // gewählt wurde. Alle neuen Feuerwehrzweige werden separat geführt.
  if(category==="brand" && q?.fwLegacyBrand && answers.fw_schadensfall!=="Brand / Rauchentwicklung") return false;
  // Die Körperkarte gehört bei Verbrennung/Verbrühung/Verätzung direkt zum
  // gewählten Verletzungsmuster. Sie darf deshalb auch ohne vorherige
  // "Verletzungsart"-Antwort sichtbar werden. Bei allen anderen Mustern
  // bleibt die normale Abhängigkeit von verletzung_v51_muster bestehen.
  if(q?.id==="verletzung_v51_koerperkarte" && isBurnMechanism()) return true;
  if(q.whenQuestion && q.whenQuestion==="med_grund" && q.whenValue==="Verletzung" && answers.med_grund==="Arbeits- / Betriebs- / Schulunfall") { /* gleicher Verletzungspfad */ } else if(q.whenQuestion&&!matches(answers[q.whenQuestion],q.whenValue)) return false;
  if(q.skipWhenQuestion&&matches(answers[q.skipWhenQuestion],q.skipWhenValue)) return false;
  if(q.whenAll&&!q.whenAll.every(condition)) return false;
  if(q.whenAny&&q.whenAny.length&&!q.whenAny.some(condition)) return false;
  if(q.whenNot&&q.whenNot.some(condition)) return false;
  if(q.whenTextIncludes&&q.whenTextIncludes.length){const ok=q.whenTextIncludes.some(c=>{const t=String(answers[c.questionId]??"").toLowerCase();return(c.terms||[]).some(term=>t.includes(String(term).toLowerCase()));});if(!ok)return false;}
  return true;
}
function isInjuryReason(){ return answers.med_grund==="Verletzung" || answers.med_grund==="Arbeits- / Betriebs- / Schulunfall"; }
function questions(){
  if(category==="aufzug") return elevatorQuestions;
  if(category==="grossschaden") return grossQuestions;
  if(category==="brand") return firefighterQuestions().map(normalizeChoiceOptions);
  let qs=Object.values(data.catalog?.[category]||{}).filter(q=>q?.id&&q?.text).map(normalizeChoiceOptions);
  if(category==="medizin") {
    const byId=new Map(qs.map(q=>[q.id,q]));
    const initial=medicalInitialQuestions.map(q=>byId.get(q.id)?{...q,...byId.get(q.id),order:q.order}:q);
    qs=qs.filter(q=>!medicalInitialQuestions.some(i=>i.id===q.id));
    qs=[...initial,...qs];
    if(isInjuryReason()) {
      const supplement=Object.values(injurySupplementQuestions);
      const oldInjury=qs.filter(q=>q.whenQuestion!=="med_grund" || (q.whenQuestion==="med_grund" && !["Verletzung","Arbeits- / Betriebs- / Schulunfall"].includes(q.whenValue)));
      const injuryCatalog=qs.filter(q=>q.whenQuestion==="med_grund" && ["Verletzung","Arbeits- / Betriebs- / Schulunfall"].includes(q.whenValue));
      qs=[...initial,...supplement,...oldInjury,...injuryCatalog];
    }
  }
  if(mode==="vu"||mode==="wasser") qs=qs.filter(q=>q.id!=="thl_art");
  return qs;
}
function isRiskAnswer(v){
  if(v===undefined||v===null||v==="")return false;
  return (Array.isArray(v)?v:[v]).some(raw=>{const x=String(raw).toLowerCase();return x.includes("ja")||x.includes("unklar")||x.includes("bewusstlos")||x.includes("atemnot")||x.includes("atemstillstand")||x.includes("keine normale")||x.includes("stark")||x.includes("eingeklemmt")||x.includes("eingeschlossen")||x.includes("explosion")||x.includes("ausbreitung")||x.includes("gefähr")||x.includes("mehr als 3 m")||x.includes("ejection")||x.includes("viele verletzt")||x.includes("viele betroffene");});
}
function hasOpenRisk(){return Object.values(answers).some(isRiskAnswer);}
function isBackgroundQuestion(q){return ["medication","allergies","history"].includes(q.id)||String(q.id).includes("extra");}
function isMedicalInitialQuestion(q){
  return category === "medizin" && ["med_wem","med_personen","med_spricht","med_demografie","med_grund"].includes(q.id);
}
function medicalBranchCount(){
  if(category!=="medizin" || answers.med_grund===undefined) return 0;
  const ids=new Set(Object.keys(data?.catalog?.medizin||{}));
  return Object.keys(answers).filter(id=>ids.has(id) && !["med_wem","med_personen","med_spricht","med_demografie","med_grund","verdachtsdiagnose"].includes(id)).length;
}
function hazmatTriggered(){
  if(answers.gefahrgut_details!==undefined) return false;
  const positive=(v)=>{
    const x=String(v??'').toLowerCase();
    return /^(ja|yes|unklar|unbekannt)/.test(x) || /gefahrgut|gefahrstoff|lkw|tank|auslauf|ausgetreten|betriebsstoff|kraftstoff|öl|oel|chemikal|leakage|kontamination|gasgeruch|chemische|radioaktiv|batterie/.test(x);
  };
  if(category==='medizin' && String(answers.med_grund||'').toLowerCase().includes('vergiftung')) return true;
  for(const [id,v] of Object.entries(answers)){
    const k=String(id).toLowerCase();
    if(/abc|gefahrgut|gefahrstoff|austritt|auslauf|betriebsstoff|kraftstoff|oel|öl|lkw|tank|chem|kontamin|vergiftung/.test(k) && positive(v)) return true;
    if(k.includes('vu_art') && /lkw|gefahrgut|tank/.test(String(v).toLowerCase())) return true;
    if(k.includes('vu_betrieb') && String(v).toLowerCase().startsWith('ja')) return true;
    if(k.includes('vu_gefahr') && String(v).toLowerCase().startsWith('ja')) return true;
  }
  return false;
}
function hazmatSummary(){
  const h=answers.gefahrgut_details;
  if(!h || typeof h!=='object') return '';
  const out=[];
  if(h.gefahrnummer){ const key=String(h.gefahrnummer).trim().toUpperCase(); const meaning=KEMLER_MEANINGS[key]; out.push(`Warntafel Gefahrnummer ${key}${meaning?` (${meaning})`:''}`); }
  if(h.un){ const key=String(h.un).replace(/\D/g,'').padStart(4,'0'); const d=UN_DANGEROUS_GOODS[key]; out.push(`Warntafel UN ${key}${d?` – ${d.name}`:''}`); if(d?.class)out.push(`Klasse ${d.class}`); }
  if(Array.isArray(h.ghs)&&h.ghs.length) out.push(`GHS: ${h.ghs.join(', ')}`); if(Array.isArray(h.adrLabels)&&h.adrLabels.length) out.push(`Gefahrzettel: ${h.adrLabels.join(', ')}`);
  if(h.transport) out.push(`Verkehrsmittel: ${h.transport}`);
  if(h.menge) out.push(`Ausgetreten: ca. ${h.menge} cm³`);
  if(h.gefahrnummer && /^X/i.test(String(h.gefahrnummer))) out.push('Wassergefährliche Reaktion gemäß X-Kennzeichnung beachten');
  return out.join(' · ');
}
function adrSymbolSvg(kind){
  const base='<svg class="adr-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">';
  const end='</svg>';
  switch(kind){
    case 'explosive': return base+'<path d="M50 6l8 22 19-13-7 24 24-1-20 14 20 14-24-1 7 24-19-13-8 24-8-24-19 13 7-24-24 1 20-14-20-14 24 1-7-24 19 13z" fill="#ff3b3b" stroke="#e60000" stroke-width="2"/><path d="M50 26l5 15 14-7-8 13 15 1-14 7 10 11-15-5 0 16-7-14-10 12 3-15-15 4 11-11-14-7 16-1-8-13 14 7z" fill="#ffd21a" stroke="#ff6a00" stroke-width="2"/>'+end;
    case 'gas-flammable': return base+'<path d="M52 9c-3 15 8 18 5 29-2 7-8 8-8 17 0 10 7 17 16 17 10 0 18-8 18-19 0-16-13-22-18-36-3 7-6 11-8 14-3-7-4-14-5-22z" fill="#111"/><path d="M39 49c-8 8-12 15-12 23 0 12 9 20 21 20 9 0 17-4 21-12-13 4-22-3-22-12 0-7 4-11 8-16-5 0-10-2-16-3z" fill="#111"/>'+end;
    case 'gas': return base+'<rect x="38" y="20" width="24" height="58" rx="7" fill="#111"/><rect x="43" y="13" width="14" height="10" rx="2" fill="#111"/><path d="M62 32h7M62 42h7M62 52h7" stroke="#111" stroke-width="4"/>'+end;
    case 'gas-toxic': return base+'<path d="M50 30c-8 0-14 6-14 14v9l-7 12 7 7 7-7 7 7 7-7 7 7 7-7-7-12v-9c0-8-6-14-14-14z" fill="#111"/><circle cx="45" cy="46" r="3" fill="#fff"/><circle cx="55" cy="46" r="3" fill="#fff"/><path d="M45 56q5 6 10 0M50 30v-8M40 26l-5-6M60 26l5-6" stroke="#111" stroke-width="4" fill="none"/>'+end;
    case 'flammable': case 'solid-flammable': case 'self-heating': case 'organic-peroxide': return base+'<path d="M51 8c-2 14 8 18 6 28-1 6-6 10-9 15-3-7-7-11-6-19-9 10-16 20-16 31 0 17 11 28 26 28 17 0 29-11 29-28 0-16-12-24-18-35-4-7-8-12-12-20z" fill="#111"/>'+end;
    case 'water-reactive': return base+'<path d="M50 10C40 26 28 40 28 58c0 17 10 30 22 30s22-13 22-30c0-18-12-32-22-48z" fill="#1597ff" stroke="#111" stroke-width="4"/><path d="M39 67c4 6 9 9 16 10" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/>'+end;
    case 'oxidizing': return base+'<circle cx="50" cy="50" r="29" fill="none" stroke="#111" stroke-width="6"/><path d="M50 22c-2 10 4 13 3 19-1 4-4 6-5 10-2-4-4-7-3-11-5 6-8 11-8 17 0 9 6 15 14 15 9 0 15-6 15-15 0-9-7-13-10-19-2-4-4-8-6-16z" fill="#111"/>'+end;
    case 'toxic': return base+'<path d="M31 65l8-8m30 8l-8-8M38 57l-8 8m32-8l8 8" stroke="#111" stroke-width="5"/><circle cx="50" cy="39" r="15" fill="#111"/><circle cx="45" cy="36" r="3" fill="#fff"/><circle cx="55" cy="36" r="3" fill="#fff"/><path d="M45 45q5 5 10 0" stroke="#fff" stroke-width="3" fill="none"/><path d="M42 53h16l5 17H37z" fill="#111"/><path d="M38 75h24" stroke="#111" stroke-width="5"/>'+end;
    case 'infectious': return base+'<g fill="none" stroke="#111" stroke-width="4"><circle cx="50" cy="50" r="13"/><circle cx="50" cy="23" r="10"/><circle cx="27" cy="63" r="10"/><circle cx="73" cy="63" r="10"/></g><circle cx="50" cy="50" r="5" fill="#111"/>'+end;
    case 'radioactive': return base+'<circle cx="50" cy="50" r="7" fill="#111"/><path d="M50 13a37 37 0 0 1 32 18l-20 12A14 14 0 0 0 50 37zM82 69a37 37 0 0 1-32 18V64a14 14 0 0 0 12-7zM18 69A37 37 0 0 1 18 31l20 12a14 14 0 0 0 0 14z" fill="#111"/>'+end;
    case 'corrosive': return base+'<path d="M18 28h28v6H18zM55 22h27v6H55z" fill="#111"/><path d="M27 34l7 14M67 28l-6 16" stroke="#111" stroke-width="5"/><circle cx="37" cy="56" r="4" fill="#111"/><path d="M24 76h30M58 76h20" stroke="#111" stroke-width="6"/><path d="M58 47l-5 12 12 4 5-12z" fill="#111"/>'+end;
    case 'misc': return base+'<path d="M22 22h10v56H22zM37 22h10v56H37zM52 22h10v56H52zM67 22h10v56H67z" fill="#111"/>'+end;
    case 'battery': return base+'<rect x="24" y="28" width="52" height="44" rx="4" fill="none" stroke="#111" stroke-width="5"/><path d="M76 42h7v16h-7zM36 39h9v22h-9zM55 39h9v22h-9z" fill="#111"/><path d="M43 30v-7h14v7" fill="none" stroke="#111" stroke-width="4"/>'+end;
    default: return base+'<circle cx="50" cy="50" r="25" fill="#111"/>'+end;
  }
}
function hazmatFieldsMarkup(h={}){
  const kem=String(h.gefahrnummer||'').replace(/[^0-9X]/gi,'').slice(0,4).toUpperCase();
  const un=String(h.un||'').replace(/\\D/g,'').slice(0,4);
  return `<div class="hazmat-plate-wrap">
    <div class="adr-orange-plate" aria-label="Orangefarbene ADR-Tafel">
      <div class="adr-cell"><span>GEFAHRNUMMER</span><input id="hazKemler" maxlength="4" value="${kem}" placeholder="X423 / 33" autocomplete="off" inputmode="text"></div>
      <div class="adr-divider"></div>
      <div class="adr-cell"><span>UN-NUMMER</span><input id="hazUN" maxlength="4" value="${un}" placeholder="1170" autocomplete="off" inputmode="numeric"></div>
    </div>
    <div class="adr-meaning">
      <div class="meaning-row"><b>Gefahr:</b><span id="hazKemlerInfo">${kem&&KEMLER_MEANINGS[kem]?KEMLER_MEANINGS[kem]:'Bedeutung erscheint automatisch'}</span></div>
      <div class="meaning-row"><b>Stoff:</b><span id="hazUNInfo">${un&&UN_DANGEROUS_GOODS[un.padStart(4,'0')]?`${UN_DANGEROUS_GOODS[un.padStart(4,'0')].name} · Klasse ${UN_DANGEROUS_GOODS[un.padStart(4,'0')].class}`:'Stoffbezeichnung erscheint automatisch'}</span></div>
    </div>
  </div>
  <div class="hazmat-section ghs-symbol-section"><h3>☑ Sichtbare Gefahrenpiktogramme (GHS / CLP)</h3><p class="hint">Die rot umrandeten GHS-Piktogramme und die ADR-Gefahrzettel getrennt erfassen. Nur tatsächlich sichtbare Kennzeichnungen anklicken.</p><div id="ghsGrid" class="ghs-grid-original"></div></div>
  <div class="hazmat-section adr-symbol-section"><h3>☑ Sichtbare ADR-Gefahrzettel</h3><p class="hint">Nur tatsächlich sichtbare transportrechtliche Gefahrzettel anklicken.</p><div id="adrGrid" class="adr-grid"></div></div>
  <div class="hazmat-grid hazmat-transport-grid">
    <label>🚚 Verkehrsmittel / Behälter<select id="hazTransport"><option value="">Bitte auswählen …</option>${TRANSPORT_TYPES.map(x=>`<option>${x}</option>`).join('')}</select></label>
    <label>💧 Wie viel ist ungefähr ausgelaufen? (cm³)<input id="hazMenge" type="number" min="0" step="1" inputmode="numeric" value="${String(h.menge||'')}" placeholder="z. B. 5000"></label>
  </div>
  <div id="hazTransportHint" class="hazmat-lookup"></div>`;
}
function wireHazmat(box,h,onSave,onClear){
  const selected=new Set(Array.isArray(h.ghs)?h.ghs:[]);
  const selectedAdr=new Set(Array.isArray(h.adrLabels)?h.adrLabels:[]);
  const ghsRemote={GHS01:'https://raw.githubusercontent.com/senaite/senaite.core/2.x/src/senaite/core/browser/static/images/ghs/GHS01.svg',GHS02:'https://raw.githubusercontent.com/senaite/senaite.core/2.x/src/senaite/core/browser/static/images/ghs/GHS02.svg',GHS03:'https://raw.githubusercontent.com/senaite/senaite.core/2.x/src/senaite/core/browser/static/images/ghs/GHS03.svg',GHS04:'https://raw.githubusercontent.com/senaite/senaite.core/2.x/src/senaite/core/browser/static/images/ghs/GHS04.svg',GHS05:'https://raw.githubusercontent.com/senaite/senaite.core/2.x/src/senaite/core/browser/static/images/ghs/GHS05.svg',GHS06:'https://raw.githubusercontent.com/senaite/senaite.core/2.x/src/senaite/core/browser/static/images/ghs/GHS06.svg',GHS07:'https://raw.githubusercontent.com/senaite/senaite.core/2.x/src/senaite/core/browser/static/images/ghs/GHS07.svg',GHS08:'https://raw.githubusercontent.com/senaite/senaite.core/2.x/src/senaite/core/browser/static/images/ghs/GHS08.svg',GHS09:'https://raw.githubusercontent.com/senaite/senaite.core/2.x/src/senaite/core/browser/static/images/ghs/GHS09.svg'};
  const gg=box.querySelector('#ghsGrid');
  GHS_SYMBOLS.forEach(([id,name])=>{
    const lab=document.createElement('label'); lab.className='ghs-choice-original';
    lab.innerHTML=`<input type="checkbox" value="${name}"><span class="ghs-original-wrap"><img src="${ghsRemote[id]}" alt="${id} ${name}" loading="lazy"></span><span class="ghs-original-name"><b>${id}</b><br>${name}</span>`;
    const inp=lab.querySelector('input'); inp.checked=selected.has(name);
    inp.onchange=()=>inp.checked?selected.add(name):selected.delete(name); gg.appendChild(lab);
  });
  const g=box.querySelector('#adrGrid');
  const ADR_ORIGINAL_IMAGES={
    ADR1:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-1-pdf.jpg?__blob=publicationFile',
    ADR1_4:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-1-4-pdf.jpg?__blob=publicationFile',
    ADR1_5:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-1-5-pdf.jpg?__blob=publicationFile',
    ADR1_6:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-1-6-pdf.jpg?__blob=publicationFile',
    ADR2_1:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-2-1-schwarz-pdf.jpg?__blob=publicationFile',
    ADR2_2:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-2-2-schwarz-pdf.jpg?__blob=publicationFile',
    ADR2_3:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-2-3-pdf.jpg?__blob=publicationFile',
    ADR3:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-3-schwarz-pdf.jpg?__blob=publicationFile',
    ADR4_1:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-4-1-pdf.jpg?__blob=publicationFile',
    ADR4_2:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-4-2-pdf.jpg?__blob=publicationFile',
    ADR4_3:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-4-3-schwarz-pdf.jpg?__blob=publicationFile',
    ADR5_1:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-5-1-pdf.jpg?__blob=publicationFile',
    ADR5_2:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-5-2-schwarz-pdf.jpg?__blob=publicationFile',
    ADR6_1:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-6-1-pdf.jpg?__blob=publicationFile',
    ADR6_2:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-6-2-pdf.jpg?__blob=publicationFile',
    ADR7:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-7a-pdf.jpg?__blob=publicationFile',
    ADR8:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-8-pdf.jpg?__blob=publicationFile',
    ADR9:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-9-pdf.jpg?__blob=publicationFile',
    ADR9A:'https://www.bmv.de/SharedDocs/DE/Anlage/G/Gefahrengut/gefahrzettel-9-a-pdf.jpg?__blob=publicationFile'
  };
  ADR_LABELS.forEach(([id,num,name,kind])=>{
    const lab=document.createElement('label'); lab.className=`adr-choice adr-${kind}`;
    const src=ADR_ORIGINAL_IMAGES[id]||'';
    lab.innerHTML=`<input type="checkbox" value="${name}"><span class="adr-diamond"><img class="adr-original" src="${src}" alt="ADR-Gefahrzettel ${num}" loading="lazy"></span><span class="adr-name">${name}</span>`;
    const inp=lab.querySelector('input'); inp.checked=selectedAdr.has(name);
    inp.onchange=()=>inp.checked?selectedAdr.add(name):selectedAdr.delete(name); g.appendChild(lab);
  });
  const kem=box.querySelector('#hazKemler'),un=box.querySelector('#hazUN'),ki=box.querySelector('#hazKemlerInfo'),ui=box.querySelector('#hazUNInfo'),tr=box.querySelector('#hazTransport'),menge=box.querySelector('#hazMenge');
  tr.value=h.transport||'';
  const update=()=>{const k=String(kem.value||'').trim().toUpperCase();ki.textContent=KEMLER_MEANINGS[k]||'Keine hinterlegte Bedeutung – Nummer prüfen.';const u=String(un.value||'').replace(/\D/g,'').slice(0,4);if(u.length){const key=u.padStart(4,'0'),d=UN_DANGEROUS_GOODS[key];ui.textContent=d?`${d.name} · Klasse ${d.class}${d.hin?` · Gefahrnummer ${d.hin}`:''}`:'UN-Nummer nicht im lokalen Datenbestand – Stoffbezeichnung bitte nicht automatisch annehmen.';}else ui.textContent='Stoffbezeichnung erscheint automatisch';};
  kem.oninput=update; un.oninput=update;
  tr.onchange=()=>{box.querySelector('#hazTransportHint').textContent=tr.value?`Transportmittel / Behälter: ${tr.value}`:'';}; tr.dispatchEvent(new Event('change'));
  const collect=()=>({gefahrnummer:String(kem.value||'').trim().toUpperCase(),un:String(un.value||'').replace(/\D/g,'').slice(0,4),ghs:[...selected],adrLabels:[...selectedAdr],transport:String(tr.value||''),menge:String(menge.value||'').trim()});
  box.querySelector('#hazNext')?.addEventListener('click',()=>onSave(collect())); box.querySelector('#hazClear')?.addEventListener('click',onClear);
  return {collect};
}
function renderHazmatQuestion(area){
  const h=answers.gefahrgut_details&&typeof answers.gefahrgut_details==='object'?answers.gefahrgut_details:{};
  const box=document.createElement('div'); box.className='hazmat-box';
  box.innerHTML=`<div class="hazmat-intro"><b>☣️ Gefahrstoff / Gefahrgut – Zusatzabfrage</b><p class="hint">Nur sichtbare bzw. bekannte Angaben eintragen. Alle Felder sind freiwillig. „Weiter“ funktioniert auch ohne Angaben.</p></div>${hazmatFieldsMarkup(h)}<div class="free-actions"><button id="hazNext" class="next-free">Weiter →</button><button id="hazClear" class="secondary unknown-btn">Keine Angaben / überspringen</button></div>`;
  wireHazmat(box,h,v=>{pushHistory();answers.gefahrgut_details=v;steps++;render();},()=>{pushHistory();answers.gefahrgut_details={gefahrnummer:'',un:'',ghs:[],adrLabels:[],transport:'',menge:''};steps++;render();});
  area.appendChild(box);
}
function openHazmat(){
  const h=answers.gefahrgut_details&&typeof answers.gefahrgut_details==='object'?answers.gefahrgut_details:{};
  openModal(`<div class="modal-title">☣️ Gefahrgut / Gefahrstoff</div><p class="hint">Gefahrnummer, UN-Nummer und sichtbare Gefahrzettel können hier jederzeit ergänzt werden. Die Angaben werden in den Einsatztext übernommen.</p><div id="hazmatModalBody"></div><div class="modal-actions"><button id="hazmatModalSave">Speichern</button><button id="hazmatModalClear" class="secondary">Angaben löschen</button><button id="hazmatModalClose" class="secondary">Schließen</button></div>`);
  const body=$('hazmatModalBody'); body.innerHTML=hazmatFieldsMarkup(h); const wired=wireHazmat(body,h,()=>{},()=>{});
  $('hazmatModalSave').onclick=()=>{answers.gefahrgut_details=wired.collect();closeModal();render();};
  $('hazmatModalClear').onclick=()=>{answers.gefahrgut_details={gefahrnummer:'',un:'',ghs:[],adrLabels:[],transport:'',menge:''};closeModal();render();};
  $('hazmatModalClose').onclick=closeModal;
}
function nextQuestion(){
  if(category==="aufzug") {
    const qs=elevatorQuestions.filter(q=>visible(q)&&answers[q.id]===undefined);
    return qs[0]||null;
  }
  if(hazmatTriggered()) return {id:"gefahrgut_details",text:"Welche Gefahrstoff-/Gefahrgutangaben sind vor Ort erkennbar?",type:"hazmat"};
  // Feuerwehr: nach der Auswahl des Schadensfalls nur noch die kurze,
  // lagebezogene 12–14-Fragen-Abfrage verwenden.
  if(category==="brand" && answers.fw_schadensfall!==undefined){
    if(steps>=14) return null;
  }
  // Verletzungspfad: erst Unfallmechanismus, danach das passende
  // Verletzungsmuster und anschließend die Körperkarte.
  // Verbrennung/Verbrühung/Verätzung ist bereits durch den Mechanismus
  // eindeutig und geht deshalb direkt zur Körperflächenkarte.
  if(category==="medizin" && isInjuryReason()){
    if(answers.verdachtsdiagnose!==undefined){
      if(answers.med_zugang===undefined) return medicalFinalQuestions.find(q=>q.id==="med_zugang");
      if(answers.med_zugang==="Nein" && answers.med_zugang_grund===undefined) return medicalFinalQuestions.find(q=>q.id==="med_zugang_grund");
      return null;
    }

    const injuryQs=questions().filter(q=>visible(q)&&answers[q.id]===undefined && q.id!=="verdachtsdiagnose");
    const mech=String(answers.verletzung_v49_mechanismus||"");

    // 1) Mechanismus immer zuerst.
    if(!mech){
      return injuryQs.find(q=>q.id==="verletzung_v49_mechanismus") || null;
    }

    // 2) Verbrennung/Verbrühung/Verätzung: keine fremden
    // Verletzungsarten abfragen – direkt Körperkarte.
    if(["Verbrennung / Verbrühung","Verätzungen"].includes(mech)){
      const map=injuryQs.find(q=>q.id==="verletzung_v51_koerperkarte");
      if(map) return map;
    }

    // 3) Bestimmte Mechanismen haben bereits ein eindeutiges Muster.
    // Dadurch werden z.B. bei Stromunfall oder Tierbiss keine unpassenden
    // Fraktur-/Verbrennungsoptionen angeboten.
    const directPattern={
      "Stromunfall":"Elektrische Verletzung / Strommarke",
      "Blitzschlag":"Elektrische Verletzung / Strommarke",
      "Tierbisse / Tierstiche":"Biss- / Stichverletzung",
      "Stich- / Pfählungsverletzung":"Stich- / Pfählungsverletzung",
      "Schnittverletzung":"Schnitt- / Riss- / Platzwunde",
      "Verbrennung / Verbrühung":"Verbrennung / Verbrühung / Verätzung",
      "Verätzungen":"Verbrennung / Verbrühung / Verätzung"
    };
    const direct=directPattern[mech];
    if(direct && answers.verletzung_v51_muster===undefined){
      answers.verletzung_v51_muster=direct;
    }

    // 4) Wenn das Verletzungsmuster noch nicht feststeht, gezielt danach fragen.
    if(answers.verletzung_v51_muster===undefined){
      const pattern=injuryQs.find(q=>q.id==="verletzung_v51_muster");
      if(pattern) return pattern;
    }

    // 5) Danach immer die Körperkarte, soweit das gewählte Muster eine
    // Lokalisierung sinnvoll macht. Keine "Unbekannt/keine Angabe"-Option.
    const map=injuryQs.find(q=>q.id==="verletzung_v51_koerperkarte");
    if(map) return map;

    // 6) Danach die restlichen relevanten Verletzungsfragen in sinnvoller Reihenfolge.
    const mechSpecific={
      "Tierbisse / Tierstiche":["verletzung_v49_tierart","verletzung_v49_tiergefahr","verletzung_v49_allergie"],
      "Stromunfall":["verletzung_v49_stromart","verletzung_v49_stromfrei","verletzung_v49_stromsymptome"],
      "Blitzschlag":["verletzung_v49_stromsymptome"],
      "Stich- / Pfählungsverletzung":["verletzung_v49_stichort"],
      "Vergewaltigung / sexueller Übergriff":["verletzung_v49_sexverletzung","verletzung_v49_sexakut"],
      "Verkehrsunfall":["verletzung_v49_vuenergie","verletzung_v49_vueingeklemmt"],
      "Sturz über 3 m / mehrere Treppenstufen":["verletzung_v49_sturzhoehe"]
    }[mech]||[];
    const priorityIds=[...mechSpecific,"verletzung_v49_blutung","verletzung_v49_atmung","verletzung_v49_bewusstsein","verletzung_v49_schmerz","verletzung_v49_weitere"];
    for(const id of priorityIds){
      const q=injuryQs.find(x=>x.id===id);
      if(q) return q;
    }
    // Zugang immer vor der Verdachtsdiagnose abfragen.
    if(answers.med_zugang===undefined) return medicalFinalQuestions.find(q=>q.id==="med_zugang");
    if(answers.med_zugang==="Nein" && answers.med_zugang_grund===undefined) return medicalFinalQuestions.find(q=>q.id==="med_zugang_grund");
    const diagnosis=Object.values(data.catalog?.medizin||{}).find(q=>q.id==="verdachtsdiagnose");
    return diagnosis||null;
  }

  const qs=questions().filter(q=>visible(q)&&answers[q.id]===undefined);
  const diagnosis=qs.find(q=>q.id==="verdachtsdiagnose");
  // Medizinischer Zugang immer ganz am Ende.
  if(category==="medizin") {
    const nonFinal=qs.filter(q=>!["verdachtsdiagnose","med_zugang","med_zugang_grund"].includes(q.id));
    const branchCount=medicalBranchCount();
    // Der Zugangscheck kommt bewusst vor der Verdachtsdiagnose.
    if(answers.med_zugang===undefined && (!nonFinal.length || branchCount>=10)) return medicalFinalQuestions.find(q=>q.id==="med_zugang");
    if(answers.med_zugang==="Nein" && answers.med_zugang_grund===undefined) return medicalFinalQuestions.find(q=>q.id==="med_zugang_grund");
    if(answers.med_zugang!==undefined && answers.verdachtsdiagnose===undefined && (!nonFinal.length || branchCount>=10)) return diagnosis||null;
  }
  if(!qs.length)return null;
  const others=qs.filter(q=>q.id!=="verdachtsdiagnose");
  if(category==="medizin" && answers.med_grund!==undefined){
    const branchCount=medicalBranchCount();
    if(branchCount>=10) return diagnosis||null;
  }
  // Feuerwehr/THL/Großschaden werden bis zum Ende ihres jeweiligen
  // sichtbaren Zweiges abgefragt; die frühere pauschale 10-Fragen-Grenze
  // würde detaillierte Einsatzlagen zu früh abschneiden.
  const pool=category==="medizin" ? others : others;
  return pool[0]||diagnosis||null;
}

function pushHistory(){history.push({answers:structuredClone(answers),steps,reaShown});}
function updateDuration(){
  const sec=Math.max(0,Math.floor((Date.now()-startTime)/1000));
  const mm=String(Math.floor(sec/60)).padStart(2,"0"), ss=String(sec%60).padStart(2,"0");
  if($("duration")) $("duration").textContent=`${mm}:${ss}`;
}
function durationText(){const sec=Math.max(0,Math.floor((Date.now()-startTime)/1000));return `${Math.floor(sec/60)}:${String(sec%60).padStart(2,"0")}`;}

function diagnosisSuggestion(){
  if(category!=="medizin")return null;
  const body=bodyMapDiagnosis();
  if(body)return body;
  const g=String(answers.med_grund||"");
  const p=String(answers.problem||"").toLowerCase();
  if(g==="Gefühlsstörung / Lähmung / Sprache / Sehstörung" || Object.keys(answers).some(k=>k.startsWith("neuro_"))) return {primary:"Möglicher akuter neurologischer Notfall",alternatives:["Möglicher Schlaganfall / TIA","Andere akute neurologische Ursache"]};
  if(g==="Brustschmerzen") return {primary:"Akuter Brustschmerz – kardiale Ursache möglich",alternatives:["Möglicher akuter Koronarsyndrom (ACS)","Andere Ursache für Brustschmerz"]};
  if(g==="Atemstörung") return {primary:"Akute Atemstörung – Ursache unklar",alternatives:["Atemwegserkrankung / Asthma / COPD","Herz-/Lungenbedingte Atemnot"]};
  if(g==="Bauchschmerzen") {
    if(Object.keys(answers).some(k=>k.startsWith("bauch_ileus_")) || String(answers.bauch_19||"")==="Ja") return {primary:"Möglicher Ileus / relevante Obstipation – Ursache unklar",alternatives:["Gastrointestinale Ursache","Andere akute abdominale Ursache"]};
    return {primary:"Akute Bauchbeschwerden – Ursache unklar",alternatives:["Magen-Darm-Erkrankung","Andere akute abdominale Ursache"]};
  }
  if(g==="Blutungen") return {primary:"Akute Blutung – Blutungsquelle gemäß Abfrage",alternatives:["Gastrointestinale Blutung","Andere Blutungsquelle"]};
  if(g==="Allergie / Anaphylaxie") return {primary:"Allergische Reaktion – Schweregrad gemäß Abfrage",alternatives:["Mögliche Anaphylaxie","Andere Ursache"]};
  if(g==="Bewusstseinsstörung / Wesensveränderung") return {primary:"Akute Bewusstseins-/Wesensveränderung – Ursache unklar",alternatives:["Neurologische Ursache","Intoxikation / Stoffwechselursache"]};
  if(g==="Herzrhythmusstörungen") return {primary:"Symptomatische Herzrhythmusstörung möglich",alternatives:["Tachykarde Rhythmusstörung","Bradykarde Rhythmusstörung"]};
  if(g==="Kollaps / Kreislaufstörung") return {primary:"Synkope / Kreislaufstörung – Ursache unklar",alternatives:["Kardiale Ursache","Andere Kreislaufursache"]};
  if(g==="Kopfschmerzen") return {primary:"Akuter Kopfschmerz – Ursache unklar",alternatives:["Migräne / primärer Kopfschmerz","Sekundäre neurologische Ursache"]};
  if(g==="Krampfanfall"){
    if(answers.med_spricht==="Ja" && (answers.krampf_27==="Ja" || answers.krampf_28==="Ja")) return {primary:"Partieller Krampfanfall möglich",alternatives:["Fokaler epileptischer Anfall","Andere neurologische Ursache"]};
    return {primary:"Krampfanfall / epileptisches Ereignis möglich",alternatives:["Erstmaliger Krampfanfall","Andere Ursache"]};
  }
  if(g==="Psychische Erkrankung / Suizid") return {primary:"Akute psychische Krise – Gefährdung gemäß Abfrage",alternatives:["Suizidale Krise","Akute psychische/psychiatrische Symptomatik"]};
  if(g==="Vergiftung") {
    if(answers.vergiftung_sub==="Pilz / unbekannter Pilz" || Object.keys(answers).some(k=>k.startsWith("pantherina_"))) return {primary:"Mögliche Pilzintoxikation / Pantherina-Syndrom",alternatives:["Andere Intoxikation","Unklare Vergiftung"]};
    return {primary:"Mögliche Intoxikation / Vergiftung",alternatives:["Unklare Exposition","Andere Ursache"]};
  }
  if(g==="Geburt / Schwangerschaft") return {primary:"Geburtshilflicher Notfall / Schwangerschaftsbeschwerden",alternatives:["Geburtsbeginn","Andere geburtshilfliche Ursache"]};
  if(g==="Verletzung" || g==="Arbeits- / Betriebs- / Schulunfall") {
    const m=String(answers.verletzung_v49_mechanismus||"");
    if(answers.verletzung_v51_muster){
      const mstr=String(answers.verletzung_v51_muster);
      const ids=Array.isArray(answers.verletzung_v51_koerperkarte)?answers.verletzung_v51_koerperkarte:[];
      const labels=ids.map(id=>injuryMapRegions.find(r=>r.id===id)?.label||id);
      if(mstr.startsWith("Amputation") && labels.length) return {primary:`Amputationsverletzung – ${labels.join(", ")}`,alternatives:["CHIR / TRAUMA – gemäß Abfrage","Schwere Extremitätenverletzung"]};
      if(mstr.startsWith("Fraktur") && labels.length) return {primary:`Verdacht Fraktur – ${labels.join(", ")}`,alternatives:["Prellung / Quetschung","Luxations- / Gelenkverletzung"]};
      if(mstr.startsWith("Luxations") && labels.length) return {primary:`Verdacht Luxation – ${labels.join(", ")}`,alternatives:["Frakturverdacht","Band-/Gelenkverletzung"]};
    }
    if(m==="Stromunfall") return {primary:"Stromunfall / elektrische Verletzung möglich",alternatives:["Elektrische Verletzung mit Verbrennung","Andere Unfallfolge"]};
    if(m==="Tierbisse / Tierstiche") return {primary:"Tierbiss / Tierstich – Verletzungs- und ggf. allergische Reaktion möglich",alternatives:["Biss-/Stichverletzung","Andere Verletzungsfolge"]};
    if(m==="Stich- / Pfählungsverletzung") return {primary:"Penetrierende Verletzung / Stich- oder Pfählungstrauma möglich",alternatives:["Weichteilverletzung","Andere Verletzungsfolge"]};
    if(m==="Verkehrsunfall") return {primary:"Verkehrsunfall mit Verletzung – Unfallmechanik gemäß Abfrage",alternatives:["Mehrfachverletzung möglich","Andere Unfallfolge"]};
    if(m==="Vergewaltigung / sexueller Übergriff") return {primary:"Mögliche Verletzungsfolge nach sexuellem Übergriff",alternatives:["Akute Verletzung","Psychische Belastungsreaktion / weitere Abklärung"]};
    if(m==="Verbrennung / Verbrühung" || m==="Verätzungen") {
      const ids=Array.isArray(answers.verletzung_v51_koerperkarte)?answers.verletzung_v51_koerperkarte:[];
      const hasBurnMap=ids.length>0;
      const vk=hasBurnMap?burnMapValue(new Set(ids)):0;
      return {primary:hasBurnMap?`${m} – betroffene Körperoberfläche ca. ${vk.toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1})} %`:m,alternatives:["Thermische Verletzung / Verbrennung","Verbrühung / Verätzung"]};
    }
    return {primary:"Akute Verletzung / Trauma – Schweregrad gemäß Abfrage",alternatives:["Kopf-/Wirbelsäulentrauma","Extremitäten-/Weichteilverletzung"]};
  }
  if(g==="Hitze- / Kälteprobleme") return {primary:"Akute Temperatur-/Expositionsstörung",alternatives:["Überwärmung","Unterkühlung"]};
  if(g==="Sonstige Schmerzen") return {primary:"Akuter Schmerz unklarer Ursache",alternatives:["Schmerzbedingter Notfall","Andere Ursache"]};
  if(p.includes("schlaganfall")||p.includes("lähmung")||p.includes("sprachstörung")) return {primary:"Möglicher akuter neurologischer Notfall",alternatives:["Möglicher Schlaganfall / TIA","Andere Ursache"]};
  return {primary:"Unklare Ursache",alternatives:["Keine eindeutige Verdachtsdiagnose"]};
}

function phaseText(){
  if(reaShown) return "Erste Hilfe / Reanimation";
  if(steps===0) return "Ersteinschätzung";
  if(category==="medizin" && answers.med_grund===undefined) return "Medizinische Ersteinschätzung";
  if(category==="medizin" && medicalBranchCount()>=10) return "Risikoanalyse / Ergebnis";
  if(category==="medizin" && (answers.med_spricht!==undefined || answers.med_demografie!==undefined)) return "Strukturierte medizinische Abfrage";
  if(category==="aufzug") return answers.aufzug_medizin==="Ja" ? "Aufzugsnotruf · medizinische Zusatzabfrage" : "Aufzugsnotruf · technische Abfrage";
  if(steps>=10) return "Risikoanalyse / Abschluss";
  return "Strukturierte Notrufabfrage";
}
function updatePhase(){
  const el=$("phase");
  if(el) el.textContent=phaseText();
}

const {regions:injuryMapRegions,burnMapValue,makeSvg}=window.NABSBodyMap;
function injuryMapLabel(){
  const m=String(answers.verletzung_v51_muster||"");
  return m.replace(" / Knochenverletzung","").replace("- / Gelenkverletzungsverdacht","");
}
function isBurnMechanism(){return ["Verbrennung / Verbrühung","Verätzungen"].includes(String(answers.verletzung_v49_mechanismus||""));}
function selectedBodyInjuries(){
  const ids=Array.isArray(answers.verletzung_v51_koerperkarte)?answers.verletzung_v51_koerperkarte:[];
  const details=answers.verletzung_v51_koerperdetails||{};
  return ids.map(id=>{const region=injuryMapRegions.find(r=>r.id===id);const raw=String(details[id]||"");const type=raw.replace(/\s*\((?:rechts|links)\)\s*$/i,"").trim();const side=(raw.match(/\((rechts|links)\)\s*$/i)||[])[1]||"";return {id,label:region?.label||id,type,side};}).filter(x=>x.id);
}
function bodyMapTypes(){return [...new Set(selectedBodyInjuries().map(x=>x.type).filter(Boolean))];}
function primaryBodyMapType(){const types=bodyMapTypes();const rank=["Amputation","Schussverletzung","Stich- / Pfählungsverletzung","Tiefe Schnittwunde","Verbrennung / Verbrühung / Verätzung","Verletzungsmechanismus schwer","Fraktur","Luxation","Quetschung","Riss- / Quetsch- / Schnittverletzung","Platzwunde / Schürfung","Prellung / Bänderverletzung","Bissverletzung","Erfrierung","Verletzungsart unklar"];return types.sort((a,b)=>(rank.indexOf(a)<0?999:rank.indexOf(a))-(rank.indexOf(b)<0?999:rank.indexOf(b)))[0]||"";}
function bodyMapDiagnosis(){const injuries=selectedBodyInjuries();const type=primaryBodyMapType();if(!type)return null;const labels=injuries.map(x=>`${x.label}${x.type?` – ${x.type}`:""}${x.side?` (${x.side})`:""}`);const loc=labels.length?` – ${labels.join(", ")}`:"";const category={"Amputation":"CHIR / TRAUMA","Schussverletzung":"TRAUMA","Stich- / Pfählungsverletzung":"TRAUMA","Tiefe Schnittwunde":"CHIR / TRAUMA","Verbrennung / Verbrühung / Verätzung":"TRAUMA","Verletzungsmechanismus schwer":"TRAUMA","Fraktur":"CHIR / TRAUMA","Luxation":"CHIR / TRAUMA","Quetschung":"TRAUMA","Riss- / Quetsch- / Schnittverletzung":"CHIR / TRAUMA","Platzwunde / Schürfung":"CHIR / TRAUMA","Prellung / Bänderverletzung":"TRAUMA","Bissverletzung":"TRAUMA","Erfrierung":"TRAUMA","Verletzungsart unklar":"UNKLAR"}[type]||"TRAUMA";const text={"Amputation":"Amputationsverletzung","Schussverletzung":"Schussverletzung","Stich- / Pfählungsverletzung":"Stich-/Pfählungsverletzung","Tiefe Schnittwunde":"Tiefe Schnittverletzung","Verbrennung / Verbrühung / Verätzung":"Thermische/chemische Verletzung","Verletzungsmechanismus schwer":"Schwere Verletzung / Trauma","Fraktur":"Frakturverdacht","Luxation":"Luxationsverdacht","Quetschung":"Quetschverletzung","Riss- / Quetsch- / Schnittverletzung":"Riss-/Quetsch-/Schnittverletzung","Platzwunde / Schürfung":"Platzwunde / Schürfung","Prellung / Bänderverletzung":"Prell-/Bänderverletzung","Bissverletzung":"Bissverletzung","Erfrierung":"Erfrierungsverletzung","Verletzungsart unklar":"Unklare Verletzung"}[type]||type;return {type,category,primary:`${text}${loc}`,alternatives:[`${category} – gemäß Abfrage`,"Weitere Verletzungsfolge / Schweregrad gemäß Abfrage"]};}
function medicalDispatchCategory(){
  if(category==="aufzug"){
    if(answers.aufzug_med_symptome==="Krampfanfall") return "NEURO";
    if(answers.aufzug_med_symptome==="Brustschmerzen") return "INTERN";
    if(answers.aufzug_med_symptome==="Starke Atemnot" || answers.aufzug_med_atmung==="Ja") return "INTERN";
    if(answers.aufzug_med_bewusstsein==="Ja") return "NEURO";
    if(answers.aufzug_med_blutung==="Ja") return "TRAUMA";
    return "UNKLAR";
  }
  const g=String(answers.med_grund||"");const body=primaryBodyMapType();if(answers.deterioration==="Herz-Kreislauf-Stillstand"||answers.deterioration==="Atmet nicht mehr"||answers.atmung==="Atemstillstand")return "REA";if(body){if(["Amputation","Tiefe Schnittwunde","Riss- / Quetsch- / Schnittverletzung","Platzwunde / Schürfung","Fraktur","Luxation"].includes(body))return "CHIR";if(body==="Verletzungsart unklar")return "UNKLAR";return "TRAUMA";}if(g==="Allergie / Anaphylaxie")return "ALLERG";if(g==="Gefühlsstörung / Lähmung / Sprache / Sehstörung"||g==="Krampfanfall")return "NEURO";if(g==="Vergiftung")return "INTOX";if(g==="Psychische Erkrankung / Suizid")return "PSYCH";if(g==="Geburt / Schwangerschaft")return "GYN";if(g==="Verkehrsunfall")return "VERKEHR";if(g==="Ertrinkungsunfall")return "WASSER";if(g==="Verletzung"||g==="Arbeits- / Betriebs- / Schulunfall"){const m=String(answers.verletzung_v49_mechanismus||"");if(m==="Stromunfall"||m==="Blitzschlag")return "STROM";if(m==="Verkehrsunfall")return "VERKEHR";if(m==="Tierbisse / Tierstiche"&&answers.verletzung_v49_allergie==="Ja")return "ALLERG";return "TRAUMA";}if(["Atemstörung","Bauchschmerzen","Bewusstseinsstörung / Wesensveränderung","Blutungen","Brustschmerzen","Herzrhythmusstörungen","Hitze- / Kälteprobleme","Kollaps / Kreislaufstörung","Kopfschmerzen","Sonstige Schmerzen","Erkrankung / medizinische Hilfeleistung"].includes(g))return "INTERN";return "UNKLAR";}
function medicalRtwCount(){
  if(category==="aufzug"){
    const p=String(answers.aufzug_personen||"");
    if(p==="Mehr als 5 Personen") return 4;
    if(p==="2–5 Personen") return 2;
    return 1;
  }
  const exact=Number(answers.med_anzahl_genau);
  if(Number.isFinite(exact)&&exact>=1)return Math.min(4,Math.round(exact));
  const p=String(answers.med_personen||"");
  if(p==="Mehr als 9 / MANV")return 4;
  if(p==="2–9")return 2;
  return 1;
}
function renderInjuryMapQuestion(q,area){
  const selected=new Set(Array.isArray(answers[q.id])?answers[q.id]:[]);
  const burn=isBurnMechanism();
  const box=document.createElement("div"); box.className="injury-map-box";
  box.innerHTML=`<div class="injury-map-summary">Markiert: <strong id="injuryMapSummary">noch nichts</strong>${burn?` · VKOF: <strong id="injuryMapPercent">0,0 %</strong>`:""}</div><div class="injury-map-stage"><img src="koerperkarte_verbrennung.jpg" alt="Körperschema Vorder- und Rückseite"><svg class="injury-map-svg" viewBox="0 0 1536 868" preserveAspectRatio="none" aria-label="Körperschema Vorder- und Rückseite"></svg></div><div class="injury-additional-controls" id="injuryAdditionalControls"><div class="injury-additional-title">Zusätzliche Angaben</div><div class="injury-additional-hint">Nur Fragen, die noch nicht beantwortet wurden:</div><div class="injury-additional-buttons"></div></div>`;
  const svg=box.querySelector('.injury-map-svg'); const summary=box.querySelector('#injuryMapSummary'); const percent=box.querySelector('#injuryMapPercent');
  const additionalControls=box.querySelector('#injuryAdditionalControls');
  const additionalButtons=additionalControls.querySelector('.injury-additional-buttons');
  const centerOptions=[
    ['Gefühlsstörung / Lähmung','verletzung_v51_sym_gefuell'],
    ['Leichte bis mäßige Schmerzen','verletzung_v51_sym_schmerz_leicht'],
    ['Starke Schmerzen','verletzung_v51_sym_schmerz_stark'],
    ['Lebensbedrohliche Blutung','verletzung_v51_sym_blutung']
  ];
  const renderAdditionalButtons=()=>{
    const state=answers.verletzung_v51_symptome||{};
    additionalButtons.innerHTML='';
    centerOptions.forEach(([label,key])=>{
      if(state[key]) return;
      const b=document.createElement('button'); b.type='button'; b.className='injury-additional-btn'; b.textContent=label+' ?';
      b.onclick=()=>{
        answers.verletzung_v51_symptome=answers.verletzung_v51_symptome||{};
        answers.verletzung_v51_symptome[key]=true;
        b.remove();
        renderSummary();
      };
      additionalButtons.appendChild(b);
    });
    additionalControls.classList.toggle('empty',additionalButtons.children.length===0);
  };
  const renderSummary=()=>{
    const details=answers.verletzung_v51_koerperdetails||{};
    summary.textContent=selected.size?[...selected].map(id=>{const r=injuryMapRegions.find(r=>r.id===id);return `${r?.label||id}${details[id]?` – ${details[id]}`:""}`}).join(" · "):"noch nichts";
    if(percent) percent.textContent=burn?Math.min(100,burnMapValue(selected)).toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1})+' %':"";
  };
  makeSvg(svg,selected,()=>{answers[q.id]=[...selected];renderSummary();});
  renderSummary();
  renderAdditionalButtons();
  const actions=document.createElement('div'); actions.className='free-actions';
  const next=document.createElement('button'); next.className='next-free'; next.textContent='Weiter →'; next.onclick=()=>{pushHistory();answers[q.id]=[...selected];steps++;render();};
  const clear=document.createElement('button'); clear.className='secondary unknown-btn'; clear.textContent='Auswahl löschen'; clear.onclick=()=>{selected.clear();answers[q.id]=[];answers.verletzung_v51_koerperdetails={};answers.verletzung_v51_symptome={};svg.querySelectorAll('.selected').forEach(x=>x.classList.remove('selected'));renderSummary();renderAdditionalButtons();};
  actions.append(next,clear); box.appendChild(actions); area.appendChild(box);
}
function renderBurnMapQuestion(q,area){ renderInjuryMapQuestion(q,area); }
function openQuestionReport(){
  const q=nextQuestion();
  if(!q || q.type==='hazmat') return;
  const typeOptions=[
    'Reihenfolge der Frage ist falsch','Frage fehlt','Frage soll gelöscht werden',
    'Frage soll neu formuliert werden','Antworten sollen geändert werden','Antwort fehlt',
    'Folgefrage ist falsch','Folgefrage fehlt','Falsche Folgefrage bei einer Antwort',
    'Einsatzstichwort / Alarmierung passt nicht','Sonstiges'
  ];
  const answerOptions=Array.isArray(q.options)?q.options:[];
  const currentAnswer=answers[q.id];
  const answerText=Array.isArray(currentAnswer)?currentAnswer.join(', '):(currentAnswer??'');
  openModal(`<div class="modal-title">⚑ Frage melden</div>
    <p class="hint">Die Meldung wird mit der exakt angezeigten Frage gespeichert und anschließend in QM2 unter <b>Fragenmeldungen</b> angezeigt.</p>
    <div class="report-question-preview"><b>${escapeHtml(q.text||'')}</b><div class="hint">Bereich: ${escapeHtml(title())} · Frage-ID: ${escapeHtml(q.id||'')}</div></div>
    <label>Was soll geändert werden?
      <input id="reportType" list="reportTypeList" class="modal-textarea" value="" placeholder="Aus Liste auswählen oder eigenen Text eingeben …">
      <datalist id="reportTypeList">${typeOptions.map(x=>`<option value="${escapeHtml(x)}">`).join('')}</datalist>
    </label>
    <label>Betroffene Antwort (optional)
      <input id="reportAnswer" list="reportAnswerList" class="modal-textarea" value="${escapeHtml(answerText)}" placeholder="Antwort auswählen oder eigene Angabe …">
      <datalist id="reportAnswerList">${answerOptions.map(x=>`<option value="${escapeHtml(x)}">`).join('')}</datalist>
    </label>
    <label>Begründung <span class="required">*</span>
      <textarea id="reportReason" class="modal-textarea" rows="5" placeholder="Was ist falsch bzw. was sollte geändert werden?"></textarea>
    </label>
    <label>Änderungsvorschlag (optional)
      <textarea id="reportSuggestion" class="modal-textarea" rows="4" placeholder="z. B. neue Formulierung, neue Antwort oder gewünschte Folgefrage …"></textarea>
    </label>
    <div class="modal-actions"><button id="sendQuestionReport">📤 Meldung absenden</button><button class="secondary modal-close">Abbrechen</button></div>
    <p id="reportStatus" class="hint"></p>`);
  const close=$('modalRoot').querySelector('.modal-close'); if(close) close.onclick=closeModal;
  $('sendQuestionReport').onclick=async()=>{
    const reason=String($('reportReason')?.value||'').trim();
    const type=String($('reportType')?.value||'').trim();
    if(!reason){$('reportStatus').textContent='Bitte eine Begründung eingeben.';return;}
    const btn=$('sendQuestionReport');btn.disabled=true;btn.textContent='⏳ Wird gespeichert …';
    try{
      const a=authState().token?authState():await anonymous();
      if(!a?.token) throw new Error('Keine Verbindung zur Meldungsverwaltung möglich.');
      await pushPublic('frageMeldungen',{
        createdAt:new Date().toISOString(),status:'neu',
        category:category||'',categoryTitle:title(),mode:mode||'',
        questionId:q.id||'',questionText:q.text||'',questionType:q.type||'choice',
        options:Array.isArray(q.options)?q.options:[],
        order:q.order??null,condition:{whenQuestion:q.whenQuestion||'',whenValue:q.whenValue??'',whenAny:q.whenAny||[],whenAll:q.whenAll||[],whenNot:q.whenNot||[]},
        reportType:type||'Sonstiges',affectedAnswer:String($('reportAnswer')?.value||'').trim(),reason,
        suggestion:String($('reportSuggestion')?.value||'').trim(),
        reportedAnswer:answerText,reportedBy:a.email||'Einsatzbearbeiter',reportedUid:a.uid||''
      });
      $('reportStatus').textContent='✓ Meldung gespeichert. Sie wird in QM2 angezeigt.';
      setTimeout(closeModal,700);
    }catch(e){btn.disabled=false;btn.textContent='📤 Meldung absenden';$('reportStatus').textContent='⚠️ '+e.message;}
  };
}
function openImprovementSuggestion(){
  openModal(`<div class="modal-title">💡 Verbesserungsvorschlag</div>
    <p class="hint">Du hast eine Idee, wie NABS/EHSI verbessert werden könnte? Der Vorschlag wird direkt an QM2 übermittelt.</p>
    <label>Betreff
      <input id="suggestionTitle" class="modal-input" maxlength="160" placeholder="Kurzer Titel …">
    </label>
    <label>Bereich
      <select id="suggestionCategory" class="modal-input">
        <option value="medizin">🚑 Rettungsdienst / Medizin</option>
        <option value="brand">🔥 Feuerwehr</option>
        <option value="thl">🛠️ THL</option>
        <option value="abc">☣️ Gefahrgut / ABC</option>
        <option value="allgemein" selected>⚙️ Allgemein / NABS</option>
        <option value="ehsi">📚 EHSI / Einsatzhilfe</option>
      </select>
    </label>
    <label>Verbesserungsvorschlag
      <textarea id="suggestionText" class="modal-textarea" rows="6" maxlength="4000" placeholder="Was sollte geändert, ergänzt oder verbessert werden? …"></textarea>
    </label>
    <div class="modal-actions"><button id="sendSuggestion">📤 Vorschlag senden</button><button class="secondary modal-close">Abbrechen</button></div>
    <p id="suggestionStatus" class="hint"></p>`);
  const modal=$('modalRoot');
  modal.querySelector('.modal-close').onclick=closeModal;
  $('sendSuggestion').onclick=async()=>{
    const title=String($('suggestionTitle')?.value||'').trim();
    const text=String($('suggestionText')?.value||'').trim();
    const categoryValue=String($('suggestionCategory')?.value||'allgemein');
    if(!title){$('suggestionStatus').textContent='Bitte einen kurzen Betreff eingeben.';return;}
    if(!text){$('suggestionStatus').textContent='Bitte den Verbesserungsvorschlag eingeben.';return;}
    const btn=$('sendSuggestion');btn.disabled=true;btn.textContent='⏳ Wird gespeichert …';
    try{
      const a=authState().token?authState():await anonymous();
      if(!a?.token) throw new Error('Keine Verbindung zur Vorschlagsverwaltung möglich.');
      await push('verbesserungsvorschlaege',{
        createdAt:new Date().toISOString(),status:'neu',title,text,category:categoryValue,
        categoryTitle:title(),mode:mode||'',questionId:currentQuestion?.id||'',
        questionText:currentQuestion?.text||'',reportedBy:a.email||'Einsatzbearbeiter',reportedUid:a.uid||''
      });
      $('suggestionStatus').textContent='✓ Vorschlag gespeichert. Er wird in QM2 angezeigt.';
      setTimeout(closeModal,800);
    }catch(e){btn.disabled=false;btn.textContent='📤 Vorschlag senden';$('suggestionStatus').textContent='⚠️ '+e.message;}
  };
}
function escapeHtml(v){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));}

function render(){
  if(reaShown)return;
  // Zurück-Button bei jedem Rendern korrekt aktivieren/deaktivieren.
  // Die History enthält den vollständigen Zustand vor der jeweils letzten Antwort.
  const previousBtn=$("previousBtn");
  if(previousBtn){
    previousBtn.disabled=history.length===0;
    previousBtn.title=history.length?"Zur vorherigen Frage zurückgehen":"Noch keine vorherige Frage vorhanden";
  }
  const q=nextQuestion();
  currentQuestion=q||null;
  if(!q){finish();return;}
  $("categoryTitle").textContent=title();
  $("progress").textContent=`Frage ${steps+1}`;
  updatePhase();
  $("questionText").textContent=q.text;
  const reportBtn=$("reportQuestionBtn"); if(reportBtn){reportBtn.disabled=q.type==="hazmat"; reportBtn.onclick=openQuestionReport;}

  const area=$("answerArea");area.innerHTML="";
  if(q.id.startsWith("erkrankung_Fieber_")){
    const note=document.createElement("div");
    note.className="guideline-note";
    note.innerHTML="<b>🌡️ Fiebermanagement bei Kindern/Jugendlichen:</b> Die Temperaturhöhe allein ist kein Grund, Fieber zu senken. Entscheidend sind Befinden und Warnzeichen. Bei warmen Händen und Füßen und deutlichem Unwohlsein können körperwarme Wadenwickel erwogen werden; bei kalten Händen/Füßen, Frieren oder Schüttelfrost nicht kühlen.";
    area.appendChild(note);
  }
  if(q.type==="hazmat") {
    renderHazmatQuestion(area);
  } else if(q.type==="burnmap") {
    renderBurnMapQuestion(q,area);
  } else if(q.type==="injurymap") {
    renderInjuryMapQuestion(q,area);
  } else if(q.type==="choice") {
    const wrap=document.createElement("div");
    const optionCount=(q.options||[]).filter(v=>String(v).trim()).length;
    wrap.className="answer-options"+(optionCount>=4?" answer-options-2col":"");
    (q.options||[]).filter(v=>String(v).trim()).forEach(v=>{const b=document.createElement("button");b.type="button";b.className="answer-option";b.textContent=v;b.onclick=()=>{pushHistory();answers[q.id]=v;steps++;if(category==="medizin"&&answers.bewusstsein==="Bewusstlos"&&["Keine normale Atmung","Atemstillstand"].includes(answers.atmung))return showREA();render();};wrap.appendChild(b);});
    area.appendChild(wrap);
  }else if(q.type==="multi"){
    const wrap=document.createElement("div");
    const optionCount=(q.options||[]).filter(v=>String(v).trim()).length;
    wrap.className="answer-options multi-options"+(optionCount>=4?" answer-options-2col":"");
    const selected=new Set(Array.isArray(answers[q.id])?answers[q.id]:[]);
    (q.options||[]).forEach(v=>{const b=document.createElement("button");b.type="button";b.className="answer-option multi-option";const paint=()=>b.textContent=(selected.has(v)?"✓ ":"")+v;paint();b.onclick=()=>{selected.has(v)?selected.delete(v):selected.add(v);paint();};wrap.appendChild(b);});
    const actions=document.createElement("div");actions.className="free-actions";const next=document.createElement("button");next.className="next-free";next.textContent="Weiter →";next.onclick=()=>{if(!selected.size)return;pushHistory();answers[q.id]=[...selected];steps++;render();};const none=document.createElement("button");none.className="secondary unknown-btn";none.textContent="Keine / unklar";none.onclick=()=>{pushHistory();answers[q.id]=["Unklar"];steps++;render();};actions.append(next,none);area.append(wrap,actions);
  }else if(q.type==="demographics") {
    const box=document.createElement("div"); box.className="demographics-box";
    const d=answers[q.id]&&typeof answers[q.id]==="object"?answers[q.id]:{};
    box.innerHTML=`<div class="demo-grid"><label>Alter in Jahren<input id="demoAge" class="free-input" type="number" min="0" max="120" inputmode="numeric" value="${d.age??""}" placeholder="z. B. 66"></label><label>Geburtsdatum<input id="demoBirth" class="free-input birthdate-keyboard" type="text" inputmode="text" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="10" value="${d.birthdate?String(d.birthdate).split("-").reverse().join("."):""}" placeholder="TT.MM.JJJJ"></label></div><div class="demo-gender"><div class="answer-label">Geschlecht</div><div class="gender-options"></div></div>`;
    const g=box.querySelector(".gender-options"); (q.fields?.genderOptions||["Männlich","Weiblich","Divers","Unbekannt"]).forEach(v=>{const label=document.createElement("label");label.className="gender-option";label.innerHTML=`<input type="radio" name="demoGender" value="${v}"> <span>${v}</span>`;if(d.gender===v)label.querySelector("input").checked=true;g.appendChild(label);});
    const ageInput=box.querySelector("#demoAge"), birthInput=box.querySelector("#demoBirth");
    const parseBirthdate=(value)=>{
      const raw=String(value||"").trim();
      const m=raw.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/);
      if(!m)return "";
      const dd=String(m[1]).padStart(2,"0"), mm=String(m[2]).padStart(2,"0"), yyyy=m[3];
      const dt=new Date(`${yyyy}-${mm}-${dd}T00:00:00`);
      if(Number.isNaN(dt.getTime())||dt.getFullYear()!=Number(yyyy)||dt.getMonth()+1!=Number(mm)||dt.getDate()!=Number(dd))return "";
      return `${yyyy}-${mm}-${dd}`;
    };
    const calcAge=(iso)=>{
      if(!iso)return "";
      const d=new Date(iso+"T00:00:00");
      if(Number.isNaN(d.getTime()))return "";
      const now=new Date();
      let age=now.getFullYear()-d.getFullYear();
      const beforeBirthday=(now.getMonth()<d.getMonth())||(now.getMonth()===d.getMonth()&&now.getDate()<d.getDate());
      if(beforeBirthday)age--;
      return age>=0&&age<=130?String(age):"";
    };
    const formatBirthdateInput=(value)=>{
      let digits=String(value||"").replace(/\D/g,"").slice(0,8);
      if(digits.length>4) return `${digits.slice(0,2)}.${digits.slice(2,4)}.${digits.slice(4)}`;
      if(digits.length>2) return `${digits.slice(0,2)}.${digits.slice(2)}`;
      return digits;
    };
    birthInput.addEventListener("input",()=>{
      const formatted=formatBirthdateInput(birthInput.value);
      if(birthInput.value!==formatted) birthInput.value=formatted;
      const iso=parseBirthdate(formatted);
      const a=calcAge(iso);
      if(a) ageInput.value=a;
    });
    birthInput.addEventListener("blur",()=>{
      const iso=parseBirthdate(birthInput.value);
      if(iso){
        const [yyyy,mm,dd]=iso.split("-");
        birthInput.value=`${dd}.${mm}.${yyyy}`;
        const a=calcAge(iso);
        if(a) ageInput.value=a;
      }
    });
    ageInput.addEventListener("input",()=>{if(ageInput.value!=="") birthInput.dataset.manualAge="1";});
    const actions=document.createElement("div");actions.className="free-actions";
    const next=document.createElement("button");next.className="next-free";next.textContent="Weiter →";next.onclick=()=>{const age=String(ageInput.value||"").trim();const birthdate=parseBirthdate(birthInput.value);const gender=box.querySelector("input[name=demoGender]:checked")?.value||"Unbekannt";const calculatedAge=calcAge(birthdate);const finalAge=calculatedAge||age;pushHistory();answers[q.id]={age:finalAge,birthdate,gender};steps++;render();};
    const noData=document.createElement("button");noData.className="secondary unknown-btn";noData.textContent="Keine Angaben vorhanden";noData.onclick=()=>{pushHistory();answers[q.id]={age:"",birthdate:"",gender:"Unbekannt"};steps++;render();};
    actions.append(next,noData);box.appendChild(actions);area.appendChild(box);
  }else{
    const box=document.createElement("div");box.className="free-answer-box";
    const input=q.type==="text"?document.createElement("textarea"):document.createElement("input");if(q.type!=="text")input.type=["date","datetime-local","number"].includes(q.type)?q.type:"text";input.className="free-input";input.value=answers[q.id]??"";input.placeholder=q.placeholder||"";input.autocomplete="off";
    if(q.id==="verdachtsdiagnose"){
      const rec=diagnosisSuggestion()||{primary:"Keine eindeutige Verdachtsdiagnose ableitbar",alternatives:["Unklare Ursache"]};
      const bodyDx=bodyMapDiagnosis();
      if(bodyDx){ input.value=bodyDx.primary; answers[q.id]=bodyDx.primary; }
      const recBox=document.createElement("div");recBox.className="diagnosis-recommendation";recBox.innerHTML=`<div class="diagnosis-recommendation-title">🤖 ${bodyDx?"Körperschema / algorithmischer Vorschlag":"Algorithmischer Verdachtsvorschlag"}</div><div class="diagnosis-recommendation-main">${rec.primary}</div><div class="hint">${bodyDx?"Das markierte Verletzungsmuster aus dem Körperschema bleibt für Kategorie und Einsatzstichwort maßgeblich.":"Nur Entscheidungshilfe – die Auswahl trifft der Disponent."}</div>`;const use=document.createElement("button");use.className="next-free";use.textContent="✓ Diesen Vorschlag übernehmen";use.onclick=()=>{input.value=rec.primary;answers[q.id]=rec.primary;};recBox.appendChild(use);const alt=document.createElement("div");alt.className="suggestions";(bodyDx?[bodyDx.category]:rec.alternatives||[]).forEach(x=>{const b=document.createElement("button");b.className="suggestion-btn";b.textContent=x;b.onclick=()=>{input.value=x;answers[q.id]=x;};alt.appendChild(b);});recBox.appendChild(alt);box.appendChild(recBox);
    }
    input.oninput=()=>answers[q.id]=input.value;box.appendChild(input);
    const actions=document.createElement("div");actions.className="free-actions";const next=document.createElement("button");next.className="next-free";next.textContent="Weiter →";next.onclick=()=>{const value=String(input.value??"").trim();if(!value&&!q.allowEmpty){input.focus();return;}pushHistory();answers[q.id]=value;steps++;render();};actions.appendChild(next);
    if(q.allowEmpty){const b=document.createElement("button");b.className="secondary unknown-btn";b.textContent="Leer lassen";b.onclick=()=>{pushHistory();answers[q.id]="";steps++;render();};actions.appendChild(b);}const unk=document.createElement("button");unk.className="secondary unknown-btn";unk.textContent="Unbekannt / keine Angabe";unk.onclick=()=>{pushHistory();answers[q.id]="Unbekannt";steps++;render();};actions.appendChild(unk);box.appendChild(actions);area.appendChild(box);
    // Die Verdachtsdiagnose soll auf Mobilgeräten nicht automatisch fokussiert
    // werden. Sonst scrollt der Browser nach jedem "Weiter" wieder zum Textfeld.
    if(q.id!=="verdachtsdiagnose") setTimeout(()=>input.focus(),50);
  }
}

let reaBeatTimer=null, reaStartedAt=0, reaBeats=0, reaAudio=null, reaBeatMs=545;
function stopREAHelper(){if(reaBeatTimer){clearInterval(reaBeatTimer);reaBeatTimer=null;}if(reaAudio){try{reaAudio.close();}catch(e){}reaAudio=null;}}
function reaBeep(){try{if(!reaAudio) reaAudio=new (window.AudioContext||window.webkitAudioContext)();const osc=reaAudio.createOscillator(),gain=reaAudio.createGain();osc.frequency.value=880;gain.gain.setValueAtTime(.0001,reaAudio.currentTime);gain.gain.exponentialRampToValueAtTime(.12,reaAudio.currentTime+.01);gain.gain.exponentialRampToValueAtTime(.0001,reaAudio.currentTime+.09);osc.connect(gain);gain.connect(reaAudio.destination);osc.start();osc.stop(reaAudio.currentTime+.1);}catch(e){console.warn("REA-Ton nicht verfügbar",e);}}
function reaBeat(){reaBeats++;const arrow=$("reaArrow"),count=$("reaCount"),timer=$("reaTime");if(count)count.textContent=String(reaBeats);if(arrow){arrow.classList.remove("rea-pulse");void arrow.offsetWidth;arrow.classList.add("rea-pulse");}reaBeep();if(timer){const sec=Math.floor((Date.now()-reaStartedAt)/1000);timer.textContent=`${String(Math.floor(sec/60)).padStart(2,"0")}:${String(sec%60).padStart(2,"0")}`;}}
function startREAHelper(){stopREAHelper();reaStartedAt=Date.now();reaBeats=0;reaBeatMs=545;answers.bewusstsein="Bewusstlos";answers.atmung="Atemstillstand";answers.deterioration="rea";reaShown=true;const start=$("reaStart"),stop=$("reaStop");if(start)start.disabled=true;if(stop)stop.disabled=false;if($("reaStatus"))$("reaStatus").textContent="REA läuft – Rhythmus 110/min";reaBeat();reaBeatTimer=setInterval(reaBeat,reaBeatMs);}
function openREAHelper(){stopREAHelper();reaBeats=0;openModal(`<div class="rea-helper"><div class="modal-title">🫀 REA – Anleitung zur Herzdruckmassage</div><p class="hint">Starten, wenn keine normale Atmung festgestellt wurde. Für Erwachsene empfiehlt die ERC-Leitlinie 2025 <b>100–120 Thoraxkompressionen pro Minute</b>; die Anweisungen der zuständigen Leitstelle haben Vorrang.</p><div class="rea-metrics"><div><span>Anzahl</span><strong id="reaCount">0</strong></div><div><span>Zeit</span><strong id="reaTime">00:00</strong></div></div><div class="rea-arrow-wrap"><div id="reaArrow" class="rea-arrow">⬇️</div><div class="rea-rate">100–120 / min</div></div><div class="rea-status" id="reaStatus">Bereit – noch nicht gestartet</div><div class="modal-actions"><button id="reaStart" class="rea-start">▶ REA START</button><button id="reaStop" class="secondary" disabled>⏹ Stoppen</button><button class="secondary modal-close">Schließen</button></div><p class="hint">Bei jedem Druck ertönt ein kurzer Ton. Die Lautstärke des Geräts beachten.</p></div>`);$("reaStart").onclick=startREAHelper;$("reaStop").onclick=()=>{stopREAHelper();$("reaStatus").textContent="Gestoppt – Anzahl und Zeit bleiben sichtbar.";$("reaStop").disabled=true;$("reaStart").disabled=false;};$("modalRoot").querySelector(".modal-close").onclick=()=>{stopREAHelper();closeModal();};}
function showREA(){reaShown=true;updatePhase();$("progress").textContent="⚠️ KRITISCHER NOTFALL";$("questionText").textContent="Reanimation sofort beginnen";$("answerArea").innerHTML=`<div class="rea-guide"><h3>🫀 PRÜFEN – RUFEN – DRÜCKEN</h3><p><b>1.</b> Telefon auf Lautsprecher und den Anweisungen der Leitstelle folgen.</p><p><b>2.</b> Reagiert die Person nicht und atmet sie nicht oder nicht normal: sofort handeln.</p><p><b>3.</b> Person auf den Rücken auf eine möglichst feste Unterlage legen.</p><p><b>4.</b> Handballen in die Mitte des Brustkorbs, zweite Hand darüber.</p><p><b>5.</b> Bei Erwachsenen etwa <b>5–6 cm</b> tief und <b>100–120/min</b> drücken und vollständig entlasten.</p><p><b>6.</b> AED holen lassen und den Geräteanweisungen folgen.</p><p class="hint">Die Anleitung der Notrufleitstelle hat Vorrang.</p><button id="reaFinish" type="button">Zur Auswertung</button></div>`;$("reaFinish").onclick=finish;}

function bodyMapHasMajorAmputation(){
  const amps=selectedBodyInjuries().filter(x=>x.type==="Amputation");
  if(!amps.length)return false;
  return amps.some(x=>!/(finger|zehe|daumen|kleiner zeh|große zehe|lange zehe|ringzehe|mittlere zehe)/i.test(String(x.label)));
}
function evaluateNotarzt(){
  if(category==="grossschaden")return [];
  const reasons=[];
  // Der Notarztindikationskatalog gilt auch dann, wenn der Einsatz über
  // Feuerwehr/THL eröffnet wurde und dort medizinisch betroffene Personen
  // vorhanden sind. Die vorhandenen medizinischen Regeln bleiben dabei die
  // maßgebliche Quelle; die Brücken unten übersetzen nur die entsprechenden
  // Feuerwehr-Antworten in die dafür benötigten medizinischen Kriterien.
  const ruleAnswers={...answers};
  if(category==="aufzug" && answers.aufzug_medizin==="Ja"){
    if(answers.aufzug_med_bewusstsein==="Ja") reasons.push("Bewusstseinsstörung / fehlende Ansprechbarkeit");
    if(answers.aufzug_med_atmung==="Ja") reasons.push("Relevante Atemstörung / schwere Atemnot");
    if(answers.aufzug_med_blutung==="Ja") reasons.push("Starke / nicht kontrollierbare Blutung");
    if(answers.aufzug_med_symptome==="Krampfanfall" && answers.aufzug_med_krampfstatus==="Ja") reasons.push("Anhaltender / wiederholter Krampfanfall");
    if(answers.aufzug_med_symptome==="Brustschmerzen") reasons.push("Akuter Brustschmerz");
    if(answers.aufzug_med_symptome==="Starke Atemnot") reasons.push("Ausgeprägte Atemnot");
    if(answers.aufzug_med_sofort==="Ja") reasons.push("Unmittelbare medizinische Gefahr");
  }
  if(category!=="medizin") {
    if(["fw_vergiftung_bewusst","fw_wasser_bewusst","fw_eis_bewusst","fw_tauch_bewusst","fw_notlage_bewusst"].some(id=>answers[id]==="Nein")) ruleAnswers.bewusstsein="Bewusstlos";
    if(["fw_vergiftung_atmung","fw_wasser_atmung","fw_tauch_atmung","fw_notlage_atmung"].some(id=>answers[id]==="Nein")) ruleAnswers.atmung="Keine normale Atmung";
    if(["fw_vergiftung_atmung"].some(id=>answers[id]==="Ja")) ruleAnswers.atem_01="Ja";
  }
  for(const r of Object.values(data.notarzt_rules||{})){
    const applies=(r.category==="medizin" || r.category===category);
    if(applies&&matches(ruleAnswers[r.questionId],r.values??r.value)) reasons.push(r.reason||r.id);
  }
  if(category==="medizin"){
    const bodyType=primaryBodyMapType();
    if(bodyType==="Amputation" && bodyMapHasMajorAmputation()) reasons.push("Größere Amputation / schwere Verletzung");
    if(bodyType==="Schussverletzung"||bodyType==="Stich- / Pfählungsverletzung") reasons.push("Penetrierende Verletzung – NEF-Indikation gemäß Lage prüfen");
    if(answers.verletzung_v49_blutung==="Ja") reasons.push("Starke / nicht kontrollierbare Blutung");
    if(answers.verletzung_v49_atmung==="Ja") reasons.push("Atemprobleme / zunehmende Atemnot");
    if(answers.verletzung_v49_bewusstsein==="Nein") reasons.push("Bewusstseinsstörung / fehlende Ansprechbarkeit");
    if(answers.verletzung_v49_schmerz==="Ja") reasons.push("Starke / zunehmende Schmerzen");
    if(bodyType==="Verbrennung / Verbrühung / Verätzung" && (answers.verletzung_v49_atmung==="Ja"||answers.verletzung_v49_blutung==="Ja"||answers.verletzung_v49_bewusstsein==="Nein")) reasons.push("Verbrennung/Verätzung mit möglicher Vitalgefährdung");
    if(answers.deterioration==="Herz-Kreislauf-Stillstand"||answers.deterioration==="Atmet nicht mehr") reasons.push("Akute Reanimationslage / Atemstillstand");
    if(answers.med_personen==="Mehr als 9 / MANV") reasons.push("MANV / mehr als 9 Betroffene");
    if(answers.atem_05==="Ja"||answers.atem_01==="Ja"&&answers.atem_03==="Nein") reasons.push("Atemstörung mit möglicher relevanter Beeinträchtigung");
    if(answers.bewusstsein_01==="Ja"&&answers.bewusstsein_02==="Nein") reasons.push("Bewusstseinsstörung / fehlende adäquate Reaktion");
    if(answers.kollaps_01==="Ja") reasons.push("Bewusstlosigkeit / Kollaps");
    if(answers.krampf_01==="Ja"||answers.krampf_05==="Ja"||answers.krampf_23==="Ja") reasons.push("Relevanter Krampfanfall");
    if(answers.neuro_01==="Ja"||answers.neuro_02==="Ja"||answers.neuro_05==="Ja"||answers.neuro_06==="Ja") reasons.push("Akute neurologische Auffälligkeit");
    if(answers.psyche_01==="Ja"||answers.psyche_04==="Ja") reasons.push("Akute Selbst-/Fremdgefährdung");
    if(answers.blutung_03==="Ja"||answers.blutung_25==="Ja") reasons.push("Starke / nicht kontrollierbare Blutung");
      if(answers.geburt_07==="Ja"||answers.geburt_12==="Ja"||answers.geburt_19==="Ja") reasons.push("Akuter geburtshilflicher Hochrisikohinweis");
    if(answers.bauch_03==="Ja"&&answers.bauch_19==="Ja") reasons.push("Möglicher Ileus / akuter abdominaler Risikohinweis");
    if(answers.vergiftung_05==="Ja"||answers.vergiftung_06==="Ja"||answers.vergiftung_07==="Ja"||answers.vergiftung_24==="Ja") reasons.push("Schwere Intoxikationszeichen");
  }
  return [...new Set(reasons)];
}
function allAnswerText(){
  return Object.values(answers).flatMap(v=>Array.isArray(v)?v:[v]).map(v=>String(v??"").toLowerCase()).join(" | ");
}
function evaluateResources(reasons){
  // Die Rettungsdienst-Fahrzeugzahl steckt im medizinischen Stichwort
  // (R1/R2/R3/R4 bzw. N1R1/N1R2/...). Deshalb hier keine zusätzlichen
  // RTW-/NEF-Einträge erzeugen. Bei Feuerwehr/THL kommt die Fahrzeugliste
  // ausschließlich aus der hinterlegten AAO.
  if(category==="grossschaden")return [];
  if(category==="medizin")return [];
  return [];
}
function fallbackStichwort(){
  if(category==="grossschaden") return null;
  if(category==="medizin"){
    const nef=evaluateNotarzt().length>0;
    const rtw=medicalRtwCount();
    const cat=medicalDispatchCategory();
    const prefix=nef?`N1R${rtw}`:`R${rtw}`;
    return {code:prefix,name:`${prefix} - ${cat}`,priority:999};
  }
  if(category==="brand") {
    const fw=String(answers.fw_schadensfall||"");
    const map={
      "Brand / Rauchentwicklung":["FW-BRAND","Brand / Rauchentwicklung"],
      "Blitzschlag":["FW-BLITZ","Blitzschlag"],
      "Gewalt":["FW-GEWALT","Gewalt / Gefahrenlage"],
      "Naturereignis":["FW-NATUR","Naturereignis / Unwetter"],
      "Räumung / Evakuierung":["FW-EVA","Räumung / Evakuierung"],
      "Terroranschlag ausgeführt":["FW-TERROR","Terroranschlag ausgeführt"],
      "Terroranschlag Drohung":["FW-TERROR-D","Terroranschlag Drohung"],
      "Vergiftung":["FW-VERGIFT","Vergiftung / Gefahrstofflage"],
      "Sonstiger MANV (FREITEXT)":["FW-MANV","Sonstiger MANV"],
      "Ertrinkungsunfall":["FW-WASSER","Ertrinkungsunfall"],
      "Eisrettung":["FW-EIS","Eisrettung"],
      "Tauchunfall":["FW-TAUCH","Tauchunfall"],
      "Wasserfahrzeug / -sportler in Not":["FW-BOOT","Wasserfahrzeug / Wassersportler in Not"],
      "Sachbergung aus dem Wasser":["FW-WASSER-SACH","Sachbergung aus dem Wasser"],
      "Tierrettung aus dem Wasser":["FW-WASSER-TIER","Tierrettung aus dem Wasser"],
      "Verkehrsunfall":["FW-VU","Verkehrsunfall"],
      "Technische Hilfeleistung":["FW-THL","Technische Hilfeleistung"],
      "Gefahrstoffaustritt / ABC":["FW-ABC","Gefahrstoffaustritt / ABC"],
      "Explosion":["FW-EXPLOSION","Explosion"],
      "Einsturz / Gebäudeschaden":["FW-EINSTURZ","Einsturz / Gebäudeschaden"],
      "Person in Notlage":["FW-NOTLAGE","Person in Notlage"],
      "Tierrettung":["FW-TIER","Tierrettung"],
      "Öl-/Kraftstoffaustritt / Umweltschaden":["FW-UMWELT","Öl-/Kraftstoffaustritt / Umweltschaden"],
      "Sonstige Feuerwehrlage (FREITEXT)":["FW-SONST","Sonstige Feuerwehrlage"]
    };
    const m=map[fw]||["FW-EINSATZ","Feuerwehreinsatz"];
    return {code:m[0],name:m[1],priority:1};
  }
  if(category==="thl") return {code:mode==="wasser"?"THL-WASSER":"THL-VU",name:mode==="wasser"?"Wasserunfall / Ertrinkungsunfall":"Verkehrsunfall / Technische Hilfeleistung",priority:1};
  return null;
}
function chooseStichwort(){
  if(category==="aufzug") return {id:"TH1",code:"TH1",name:"Technische Hilfeleistung – Befreiung Person Aufzug",priority:999};
  if(category==="grossschaden")return null;
  const list=Object.values(data.einsatzstichworte||{}).filter(s=>s.category===category&&s.enabled!==false&&(s.conditions||[]).every(c=>matches(answers[c.questionId],c.values??c.value)));
  if(category==="medizin" && primaryBodyMapType()){
    const desired=medicalDispatchCategory();
    const nef=evaluateNotarzt().length>0;
    const rtw=medicalRtwCount();
    const prefix=nef?`N1R${rtw}`:`R${rtw}`;
    const exact=list.filter(s=>String(s.code||"").toUpperCase()===prefix && String(s.name||"").toUpperCase().includes(desired));
    const sameCode=list.filter(s=>String(s.code||"").toUpperCase()===prefix && String(s.name||"").toUpperCase().includes(desired));
    if(exact.length)return exact.sort((a,b)=>(b.priority||0)-(a.priority||0))[0];
    if(sameCode.length)return sameCode.sort((a,b)=>(b.priority||0)-(a.priority||0))[0];
    const byCat=list.filter(s=>String(s.name||"").toUpperCase().includes(desired));
    if(byCat.length)return byCat.sort((a,b)=>(b.priority||0)-(a.priority||0))[0];
    return fallbackStichwort();
  }
  const specific=list.filter(s=>!['MED_ALL','MED_ALLGEMEIN','THL_ALLGEMEIN','ABC_ALLGEMEIN'].includes(s.id));
  return(specific.length?specific:list).sort((a,b)=>(b.priority||0)-(a.priority||0))[0]||fallbackStichwort();
}
const dispatchSourceTexts = {"abc_art": "Welche ABC-/Gefahrgutlage liegt vor", "stoff": "Welcher Stoff ist bekannt oder wird vermutet", "austritt": "Tritt der Stoff aktuell aus oder besteht eine Leckage", "menge": "Kann die Menge bzw. Ausdehnung des Stoffes ungefähr eingeschätzt werden", "betroffen": "Sind Personen betroffen oder kontaminiert", "anzahl": "Wie viele Personen sind ungefähr betroffen", "symptome": "Welche Beschwerden/Symptome bestehen bei betroffenen Personen", "kontaktweg": "Wie kam es zum Kontakt", "kennzeichnung": "Ist eine Kennzeichnung/UN-Nummer/Gefahrzettel erkennbar", "geruch": "Ist ein auffälliger Geruch oder sichtbarer Dampf vorhanden", "wind": "Ist die Windrichtung bekannt bzw. relevant", "ausbreitung": "Breitet sich der Stoff weiter aus oder gelangt er in Kanalisation/Gewässer", "feuer_explosion": "Besteht zusätzlich Brand-, Explosions- oder Reaktionsgefahr", "strom": "Sind elektrische Anlagen/Leitungen im Gefahrenbereich", "evakuierung": "Sind weitere Personen im Gefahrenbereich und müssen sie sich entfernen", "deko": "Ist eine Dekontamination erforderlich oder bereits begonnen", "fahrzeug": "Ist ein Fahrzeug/Transportbehälter beteiligt", "behaelter": "Ist ein Behälter beschädigt, erwärmt oder unter Druck", "zugang": "Gibt es Besonderheiten beim Zugang zur Einsatzstelle", "abc_extra_1": "Sind Gullys/Abflüsse in der Nähe betroffen", "abc_extra_2": "Sind Gewässer in der Nähe gefährdet", "abc_extra_3": "Sind geschlossene Räume mit möglicher Stoffkonzentration betroffen", "abc_extra_4": "Ist der Stoff in einem Gebäude freigesetzt worden", "abc_extra_5": "Sind mehrere Bereiche/Etagen betroffen", "abc_extra_6": "Ist eine Geruchsbelästigung ohne sichtbaren Austritt vorhanden", "abc_extra_7": "Gibt es eine bekannte Stoffinformation aus Sicherheitsdatenblatt/Transportpapier", "abc_extra_8": "Ist die Stoffidentifikation unsicher oder widersprüchlich", "abc_extra_9": "Besteht Gefahr für Einsatzkräfte durch unbekannte Atmosphäre", "abc_extra_10": "Ist die Einsatzstelle bereits abgesperrt", "abc_extra2_1": "Sind Kennzeichnungen aus sicherer Entfernung ablesbar", "abc_extra2_2": "Ist eine Rauch-/Dampfentwicklung sichtbar", "abc_extra2_3": "Gibt es Hinweise auf eine exotherme Reaktion/Erwärmung", "abc_extra2_4": "Ist ein Transportfahrzeug beteiligt", "abc_extra2_5": "Ist ein Gefahrgutbehälter umgestürzt oder beschädigt", "abc_extra2_6": "Sind Personen außerhalb des unmittelbaren Bereichs betroffen", "abc_extra2_7": "Muss ein Gebäude geräumt werden", "abc_extra2_8": "Ist die Lageentwicklung zunehmend", "abc_extra2_9": "Besteht Gefahr durch Windverfrachtung", "abc_extra2_10": "Sind Kanalisation oder Oberflächengewässer gefährdet", "abc_extra2_11": "Sind Schutz-/Absperrmaßnahmen bereits eingeleitet", "abc_extra2_12": "Ist eine Dekontaminationsstelle erforderlich", "abc_extra2_13": "Sind mehrere Stoffe beteiligt", "abc_extra2_14": "Ist die Stoffidentifikation aus sicherer Entfernung möglich", "abc_extra2_15": "Sind weitere Einsatzstellen/Objekte betroffen", "fw_schadensfall": "Um welche Art von Schadensfall handelt es sich", "objekt": "Um was für ein Objekt handelt es sich", "feuerart": "Was wird wahrgenommen", "brandumfang": "Wie groß ist der betroffene Bereich ungefähr", "etage": "Welche Etage ist betroffen", "wohneinheit": "Welche Wohneinheit ist betroffen", "weitere_etagen": "Sind weitere Etagen vom Rauch/Feuer betroffen oder gefährdet", "personen_im_objekt": "Befinden sich noch Personen im Gebäude oder unmittelbaren Gefahrenbereich", "personen_anzahl": "Wie viele Personen befinden sich noch im Gebäude/Gefahrenbereich", "person_wohnung": "Sind Personen in der betroffenen Wohnung bzw. im betroffenen Bereich", "rauchbetroffene": "Gibt es bereits gerettete Personen mit Rauchgas-/Rauchbelastung", "rettung_weg": "Ist der Flucht-/Rettungsweg durch Rauch oder Feuer beeinträchtigt", "nachbar": "Sind angrenzende Wohnungen/Räume ebenfalls betroffen oder gefährdet", "fahrzeug_lage": "Wo befindet sich der Fahrzeugbrand", "strom_gas": "Besteht eine zusätzliche Gefahr durch Strom, Gas oder andere Energiequellen", "gasflaschen": "Sind Gasflaschen, Druckbehälter oder andere gefährliche Behälter im Gefahrenbereich", "brandgut": "Was brennt bzw. welcher Bereich ist betroffen", "brand_extra_1": "Sind Treppenraum oder Flure verraucht", "brand_extra_2": "Ist ein Aufzug als Zugangs-/Rettungsweg betroffen", "brand_extra_3": "Ist eine Brandmeldeanlage ausgelöst", "brand_extra_4": "Ist eine automatische Löschanlage vorhanden/ausgelöst", "brand_extra_5": "Ist eine Person vermisst", "brand_extra_6": "Sind Kinder oder hilfsbedürftige Personen betroffen", "brand_extra_7": "Sind Personen eingeschlossen", "brand_extra_8": "Ist eine Menschenrettung aktuell erforderlich", "brand_extra_9": "Besteht Einsturzgefahr oder eine auffällige Gebäudeschädigung", "brand_extra_10": "Sind Nachbargebäude gefährdet", "brand_extra_11": "Ist die Brandstelle von außen sichtbar", "brand_extra_12": "Gibt es Explosionen oder Knallgeräusche", "brand_extra_13": "Sind Flüssigkeiten ausgetreten, die brennen könnten", "brand_extra_14": "Sind Photovoltaikanlage oder Batteriespeicher vorhanden/betroffen", "brand_extra_15": "Ist eine Tiefgarage oder größere Garage betroffen", "brand_extra_16": "Sind mehrere Fahrzeuge betroffen", "brand_extra_17": "Sind Tiere im Gebäude/Gefahrenbereich", "brand_extra_18": "Kann die Feuerwehrzufahrt erreicht werden", "brand_extra_19": "Gibt es eine bekannte besondere Gefahr im Objekt", "brand_extra_20": "Ist die Lageentwicklung seit Beginn zunehmend", "brand_extra2_1": "Ist das Treppenhaus als Flucht-/Rettungsweg nutzbar", "brand_extra2_2": "Ist eine Wohnungstür offen oder verschlossen", "brand_extra2_3": "Sind Fenster aus dem betroffenen Bereich offen oder beschädigt", "brand_extra2_4": "Besteht Gefahr durch herunterfallende Bauteile", "brand_extra2_5": "Sind Atemschutz-/Rauchgasgefahren für Personen im Gebäude anzunehmen", "brand_extra2_6": "Ist die Brandstelle bereits durch Personen verlassen worden", "brand_extra2_7": "Gibt es Hinweise auf eine Brandstiftung oder unklare Ursache", "brand_extra2_8": "Sind Gas-/Druckbehälter erwärmt oder dem Feuer ausgesetzt", "brand_extra2_9": "Sind gefährliche Stoffe oder Chemikalien im Brandbereich bekannt", "brand_extra2_10": "Ist eine Wasserversorgung/Feuerwehrzufahrt problematisch", "brand_extra2_11": "Sind Photovoltaikmodule auf dem Dach betroffen", "brand_extra2_12": "Ist ein Batteriespeicher betroffen", "brand_extra2_13": "Sind Fahrzeuge in einer Garage/Tiefgarage gefährdet", "brand_extra2_14": "Besteht Gefahr der Brandausbreitung auf Nachbargebäude", "brand_extra2_15": "Sind Personen auf Balkon/Fenster aufmerksam geworden oder dort eingeschlossen", "med_wem": "Geht es um Sie oder um jemand anderen", "med_personen": "Wie viele Personen sind betroffen", "med_spricht": "Kann der Patient sprechen", "med_demografie": "Wie alt ist der Patient", "med_grund": "Sagen Sie mir bitte den genauen Grund Ihres Anrufes", "allergie_01": "Bestehen aktuell Atemprobleme oder eine zunehmende Atemnot", "allergie_02": "Ist die Person wach und ansprechbar", "allergie_03": "Sind Schwellungen an Lippen, Zunge, Mund oder Hals vorhanden", "allergie_04": "Bestehen Kreislaufprobleme, starke Schwäche oder Kollapsneigung", "allergie_05": "Gab es kurz vor Beginn einen möglichen Auslöser", "allergie_06": "Begannen die Beschwerden plötzlich", "allergie_07": "Bestehen Hautveränderungen wie Quaddeln, Rötung oder Juckreiz", "allergie_08": "Bestehen Übelkeit, Erbrechen oder Bauchbeschwerden", "allergie_09": "Hat die Person bereits ein Notfallmedikament angewendet", "allergie_10": "Ist die Stimme verändert oder das Schlucken erschwert", "allergie_11": "Wird die Atmung beim Sprechen oder Liegen schlechter", "allergie_12": "Gab es schon einmal eine ähnliche Reaktion", "allergie_13": "Ist eine bekannte Allergie vorhanden", "allergie_14": "War der Auslöser ein Lebensmittel", "allergie_15": "War der Auslöser ein Medikament", "allergie_16": "War der Auslöser ein Insektenstich/-biss", "allergie_17": "War der Auslöser ein Kontaktstoff oder eine Chemikalie", "allergie_18": "Bestehen zusätzlich Brustbeschwerden", "allergie_19": "Besteht Schwindel oder eine deutliche Benommenheit", "allergie_20": "Ist die Haut auffällig blass, grau oder blau", "allergie_21": "Bestehen Kribbeln oder Taubheitsgefühle", "allergie_22": "Ist die Person allein", "allergie_23": "Kann der Auslöser weiterhin einwirken", "allergie_24": "Wird die Reaktion trotz Maßnahmen stärker", "allergie_25": "Gibt es weitere betroffene Personen mit ähnlichen Beschwerden", "allergie_26": "Was ist über den Verlauf seit Beginn bekannt", "atem_01": "Besteht aktuell Atemnot oder eine deutlich erschwerte Atmung", "atem_02": "Ist die Person wach und ansprechbar", "atem_03": "Kann die Person ganze Sätze sprechen", "atem_04": "Ist die Atmung sehr schnell, sehr langsam oder auffällig", "atem_05": "Sind Lippen/Gesicht blau oder grau verfärbt", "atem_06": "Bestehen pfeifende Atemgeräusche", "atem_07": "Bestehen ungewöhnliche Geräusche bei der Einatmung", "atem_08": "Besteht der Verdacht auf Fremdkörper/Aspiration", "atem_09": "Ist die Atemnot plötzlich aufgetreten", "atem_10": "Besteht eine bekannte Asthma- oder COPD-Erkrankung", "atem_11": "Besteht eine bekannte Herz- oder Lungenerkrankung", "atem_12": "Gab es einen Unfall oder eine Verletzung im Zusammenhang mit der Atemnot", "atem_13": "Bestehen Brustschmerzen gleichzeitig", "atem_14": "Bestehen Husten oder auffälliger Auswurf", "atem_15": "Besteht Fieber oder ein Infektverdacht", "atem_16": "Wird die Atmung im Liegen schlechter", "atem_17": "Besteht eine bekannte Allergie oder mögliche allergische Reaktion", "atem_18": "Hat die Person ein Inhalations-/Notfallmedikament angewendet", "atem_19": "Hat sich die Atemnot trotz Maßnahmen verschlechtert", "atem_20": "Bestehen Schwellungen im Mund-/Rachenbereich", "atem_21": "Ist die Person sehr erschöpft oder kann kaum noch sprechen", "atem_22": "Gab es Rauch-/Gas-/Chemikalienkontakt", "atem_23": "Ist die Atemnot nach einem Verschlucken begonnen", "atem_24": "Besteht eine Schwangerschaft oder kürzliche Geburt", "atem_25": "Ist eine Beatmung oder ein Atemhilfsmittel vorhanden", "atem_26": "Wie hat sich die Atemnot seit Beginn entwickelt", "bauch_01": "Sind die Bauchschmerzen aktuell stark oder sehr stark", "bauch_02": "Begannen die Bauchschmerzen plötzlich", "bauch_03": "Besteht ein harter oder deutlich gespannter Bauch", "bauch_04": "Bestehen Übelkeit oder Erbrechen", "bauch_05": "Ist Blut im Erbrochenen sichtbar", "bauch_06": "Ist Blut oder schwarzer Stuhl aufgefallen", "bauch_07": "Besteht Fieber oder Schüttelfrost", "bauch_08": "Besteht eine deutliche Kreislaufverschlechterung", "bauch_09": "Kann die Person normal trinken", "bauch_10": "Kann Stuhl abgesetzt werden", "bauch_11": "Können Winde abgehen", "bauch_12": "Ist der Bauch deutlich gebläht", "bauch_13": "Gab es eine Bauchoperation in der Vorgeschichte", "bauch_14": "Besteht ein bekannter Leisten-/Narbenbruch", "bauch_15": "Besteht eine bekannte chronische Darmerkrankung", "bauch_16": "Besteht eine Schwangerschaftsmöglichkeit", "bauch_17": "Sind die Beschwerden nach einer ungewöhnlich großen Mahlzeit aufgetreten", "bauch_18": "Wurde eine sehr große Menge Obst wie Orangen/Mandarinen gegessen und besteht danach starke Verstopfung", "bauch_19": "Besteht der Verdacht auf Darmverschluss (Ileus) anhand von Schmerzen, Aufblähung, Erbrechen und fehlendem Stuhl/Wind", "bauch_20": "Sind die Schmerzen kolikartig/wellenförmig", "bauch_21": "Strahlen die Schmerzen in Rücken oder Schulter aus", "bauch_22": "Bestehen Probleme beim Wasserlassen", "bauch_23": "Bestehen gynäkologische Beschwerden oder vaginale Blutungen", "bauch_24": "Ist der Schmerz bei Bewegung oder Erschütterung deutlich stärker", "bauch_25": "Gab es einen Bauchunfall oder Schlag auf den Bauch", "bauch_26": "Wie hat sich der Schmerz seit Beginn entwickelt", "bewusstsein_01": "Ist die Person aktuell ansprechbar", "bewusstsein_02": "Reagiert die Person auf Ansprache", "bewusstsein_03": "Reagiert die Person auf Berührung", "bewusstsein_04": "Ist eine plötzliche Wesensveränderung aufgefallen", "bewusstsein_05": "Ist die Person zeitlich/örtlich nicht orientiert", "bewusstsein_06": "Bestehen Sprach- oder Verständigungsprobleme", "bewusstsein_07": "Bestehen neue Lähmungen oder Gefühlsstörungen", "bewusstsein_08": "Bestehen neue Sehstörungen", "bewusstsein_09": "Besteht eine ungewöhnliche Schläfrigkeit", "bewusstsein_10": "Gab es einen Sturz oder Kopfstoß", "bewusstsein_11": "Bestehen Krämpfe oder Zuckungen", "bewusstsein_12": "Bestehen Atemprobleme", "bewusstsein_13": "Bestehen Brustschmerzen", "bewusstsein_14": "Bestehen starke Kopfschmerzen", "bewusstsein_15": "Besteht Fieber", "bewusstsein_16": "Besteht der Verdacht auf Alkohol-/Drogen-/Medikamenteneinfluss", "bewusstsein_17": "Besteht der Verdacht auf Vergiftung", "bewusstsein_18": "Ist Diabetes bekannt", "bewusstsein_19": "Wurde ein auffälliger Blutzucker gemessen", "bewusstsein_20": "Gab es eine kürzliche Infektion oder Erkrankung", "bewusstsein_21": "Besteht Nackensteifigkeit", "bewusstsein_22": "Gab es eine neue schwere psychische Belastung", "bewusstsein_23": "Besteht eine Eigen- oder Fremdgefährdung", "bewusstsein_24": "Ist die Veränderung plötzlich aufgetreten", "bewusstsein_25": "Ist die Person seit dem Ereignis wieder vollständig normal", "bewusstsein_26": "Wie entwickelt sich die Bewusstseinsstörung", "blutung_01": "Ist die Person durch ein Ereignis/Trauma verletzt worden", "blutung_02": "Wo befindet sich die Blutung", "blutung_03": "Ist die Blutung aktuell stark oder nicht kontrollierbar", "blutung_04": "Bestehen Kreislaufprobleme, Schwäche oder Kollapsneigung", "blutung_05": "Ist die Person blass, kalt-schweißig oder ungewöhnlich schläfrig", "blutung_06": "Besteht Schwindel oder Beinahe-Bewusstlosigkeit", "blutung_07": "Nimmt die Person Blutverdünner/Antikoagulanzien", "blutung_08": "Ist eine Gerinnungsstörung bekannt", "blutung_09": "Hat die Blutung plötzlich begonnen", "blutung_10": "Ist die Blutungsquelle sichtbar und erreichbar", "blutung_11": "Konnte die Blutung bisher gestoppt werden", "blutung_12": "Hat die Blutungsmenge zugenommen", "blutung_13": "Bestehen zusätzlich starke Schmerzen", "blutung_14": "Bestehen Atemprobleme", "blutung_15": "Ist Blut in Erbrochenem oder Speichel", "blutung_16": "Ist der Stuhl schwarz/teerartig oder blutig", "blutung_17": "Bestehen starke Bauchschmerzen", "blutung_18": "Besteht eine Schwangerschaft oder kürzliche Geburt", "blutung_19": "Bestehen starke vaginale Blutungen", "blutung_20": "Besteht eine Harnblutung", "blutung_21": "Besteht eine starke Nasen-/Rachenblutung", "blutung_22": "Besteht eine Blutung aus einer Varize/Beinvarize", "blutung_23": "Besteht eine Blutung aus Shunt, Katheter oder Zugang", "blutung_24": "Ist eine Druckmaßnahme bereits durchgeführt worden", "blutung_25": "Ist die Person während der Blutung kollabiert oder bewusstlos geworden", "blutung_26": "Wie entwickelt sich die Blutung", "brust_01": "Bestehen aktuell Brustschmerzen oder Druckgefühl", "brust_02": "Begannen die Beschwerden plötzlich", "brust_03": "Strahlen die Beschwerden in Arm, Schulter, Rücken, Hals oder Kiefer aus", "brust_04": "Bestehen gleichzeitig Atemnot, kalter Schweiß oder Übelkeit", "brust_05": "Ist die Person blass oder kreislaufinstabil", "brust_06": "Bestehen Herzrhythmusstörungen oder Herzrasen", "brust_07": "Ist eine koronare Herzerkrankung bekannt", "brust_08": "Ist eine Herzinsuffizienz bekannt", "brust_09": "Besteht Bluthochdruck", "brust_10": "Ist Diabetes bekannt", "brust_11": "Raucht die Person oder hat sie früher stark geraucht", "brust_12": "Gab es eine körperliche Belastung vor Beginn", "brust_13": "Besteht ein Zusammenhang mit Atmung oder Husten", "brust_14": "Gab es einen Brustkorb-Unfall", "brust_15": "Ist der Schmerz stechend, reißend oder ungewöhnlich", "brust_16": "Besteht eine Ohnmacht oder Beinahe-Ohnmacht", "brust_17": "Besteht neurologische Auffälligkeit gleichzeitig", "brust_18": "Besteht Fieber oder Infektzeichen", "brust_19": "Wurde bereits ein Notfallmedikament genommen", "brust_20": "Hat sich der Schmerz seit Beginn verändert", "brust_21": "Besteht aktuell eine starke Verschlechterung", "brust_22": "Besteht eine bekannte Gefäßerkrankung", "brust_23": "Besteht eine Schwangerschaft oder kürzliche Geburt", "brust_24": "Bestehen Schluckbeschwerden oder Schmerzen hinter dem Brustbein", "brust_25": "Bestehen Rücken-/Oberbauchschmerzen gleichzeitig", "brust_26": "Wie ist der aktuelle Verlauf", "erkrankung_01": "Ist die Person aktuell deutlich beeinträchtigt oder krank wirkend", "erkrankung_02": "Ist die Person wach und ansprechbar", "erkrankung_03": "Bestehen Atemprobleme", "erkrankung_04": "Bestehen Brustschmerzen", "erkrankung_05": "Bestehen Bauchschmerzen", "erkrankung_06": "Bestehen starke Schmerzen", "erkrankung_07": "Bestehen Fieber oder Schüttelfrost", "erkrankung_08": "Bestehen Erbrechen oder Durchfall", "erkrankung_09": "Besteht eine deutliche Kreislaufverschlechterung", "erkrankung_10": "Besteht eine neue neurologische Auffälligkeit", "erkrankung_11": "Besteht eine bekannte relevante Vorerkrankung", "erkrankung_12": "Wurden Medikamente neu begonnen oder verändert", "erkrankung_13": "Wurde ein auffälliger Blutdruck gemessen", "erkrankung_14": "Wurde ein auffälliger Blutzucker gemessen", "erkrankung_15": "Bestehen Probleme beim Wasserlassen", "erkrankung_16": "Bestehen Probleme beim Gehen oder Stehen", "erkrankung_17": "Besteht eine mögliche Infektion", "erkrankung_18": "Besteht eine mögliche Vergiftung/Überdosierung", "erkrankung_19": "Gab es einen Sturz oder Unfall", "erkrankung_20": "Besteht eine allergische Reaktion", "erkrankung_21": "Besteht eine Schwangerschaft oder kürzliche Geburt", "erkrankung_22": "Besteht eine deutliche Verschlechterung während des Telefonats", "erkrankung_23": "Sind mehrere Personen ähnlich erkrankt", "erkrankung_24": "Ist der Beginn plötzlich gewesen", "erkrankung_25": "Ist die Ursache weiterhin unklar", "erkrankung_26": "Wie entwickelt sich der Zustand", "geburt_01": "Besteht eine Schwangerschaft", "geburt_02": "Bestehen aktuell Wehen", "geburt_03": "Sind die Wehen regelmäßig", "geburt_04": "Ist Fruchtwasser abgegangen", "geburt_05": "Besteht eine vaginale Blutung", "geburt_06": "Bestehen starke oder zunehmende Schmerzen", "geburt_07": "Ist das Kind bereits sichtbar oder kommt es zur Geburt", "geburt_08": "Besteht ein starker Pressdrang", "geburt_09": "Ist die Schwangerschaft bekannt als Risikoschwangerschaft", "geburt_10": "Ist eine Mehrlingsschwangerschaft bekannt", "geburt_11": "Besteht eine Beckenendlage oder Querlage nach bisheriger Information", "geburt_12": "Ist die Nabelschnur sichtbar/vorgefallen", "geburt_13": "Hat sich die Fruchtlage ungewöhnlich verändert", "geburt_14": "Bestehen Kreislaufprobleme oder Bewusstseinsstörungen", "geburt_15": "Bestehen Atemprobleme bei der Schwangeren", "geburt_16": "Bestehen starke Kopfschmerzen/Sehstörungen", "geburt_17": "Bestehen Krampfanfälle", "geburt_18": "Ist eine kürzliche Geburt erfolgt", "geburt_19": "Besteht eine starke Blutung nach Geburt", "geburt_20": "Ist das Neugeborene bereits geboren", "geburt_21": "Atmet das Neugeborene normal", "geburt_22": "Reagiert das Neugeborene", "geburt_23": "Besteht eine bekannte Plazenta-/Geburtskomplikation", "geburt_24": "Ist die Entfernung zur nächsten geeigneten Klinik bekannt", "geburt_25": "Ist eine Hebamme/ärztliche Betreuung vor Ort", "geburt_26": "Wie entwickelt sich die Situation", "neuro_01": "Bestehen neue Lähmungen oder Kraftverluste", "neuro_02": "Hängt ein Mundwinkel herab", "neuro_03": "Kann die Person beide Arme gleich gut heben", "neuro_04": "Kann die Person verständlich sprechen", "neuro_05": "Bestehen neue Sehstörungen oder Doppelbilder", "neuro_06": "Besteht eine neue deutliche Gang-/Gleichgewichtsstörung", "neuro_07": "Bestehen neue Taubheitsgefühle", "neuro_08": "Begannen die Beschwerden plötzlich", "neuro_09": "Ist der Beginnzeitpunkt bekannt", "neuro_10": "Bestehen starke Kopfschmerzen gleichzeitig", "neuro_11": "Bestehen Bewusstseinsstörungen", "neuro_12": "Bestehen Krampfanfälle", "neuro_13": "Besteht Nackensteifigkeit", "neuro_14": "Besteht Fieber", "neuro_15": "Gab es einen Sturz/Kopfstoß", "neuro_16": "Nimmt die Person Blutverdünner", "neuro_17": "Ist ein früherer Schlaganfall/TIA bekannt", "neuro_18": "Besteht eine bekannte Epilepsie", "neuro_19": "Besteht eine bekannte Migräne", "neuro_20": "Sind die Symptome seit Beginn besser geworden", "neuro_21": "Sind die Symptome seit Beginn schlechter geworden", "neuro_22": "Sind mehrere neurologische Symptome gleichzeitig vorhanden", "neuro_23": "Ist die Person aktuell allein", "neuro_24": "Besteht eine mögliche Vergiftung", "neuro_25": "Besteht eine Schwangerschaft oder kürzliche Geburt", "neuro_26": "Wie ist der Verlauf seit Beginn", "herzrhythmus_01": "Besteht aktuell Herzrasen oder ein auffällig langsamer Puls", "herzrhythmus_02": "Bestehen Brustschmerzen", "herzrhythmus_03": "Bestehen Atemnot oder Luftnot", "herzrhythmus_04": "Ist die Person bewusstseinsgestört oder kollabiert", "herzrhythmus_05": "Bestehen Schwindel oder Beinahe-Ohnmacht", "herzrhythmus_06": "Begann das Herzrasen plötzlich", "herzrhythmus_07": "Ist eine Herzrhythmusstörung bekannt", "herzrhythmus_08": "Ist eine Herzerkrankung bekannt", "herzrhythmus_09": "Ist ein Herzschrittmacher/ICD vorhanden", "herzrhythmus_10": "Nimmt die Person Herz-/Blutdruckmedikamente", "herzrhythmus_11": "Wurde ein Pulswert gemessen", "herzrhythmus_12": "Wurde ein Blutdruckwert gemessen", "herzrhythmus_13": "Besteht eine deutliche Schwäche", "herzrhythmus_14": "Besteht kalter Schweiß oder Blässe", "herzrhythmus_15": "Bestehen neurologische Auffälligkeiten", "herzrhythmus_16": "Gab es körperliche Belastung vor Beginn", "herzrhythmus_17": "Besteht Fieber oder Infekt", "herzrhythmus_18": "Besteht eine mögliche Vergiftung/Überdosierung", "herzrhythmus_19": "Hat die Person das Ereignis bereits öfter erlebt", "herzrhythmus_20": "Ist die Herzfrequenz weiterhin auffällig", "herzrhythmus_21": "Besteht eine Schwangerschaft oder kürzliche Geburt", "herzrhythmus_22": "Besteht eine bekannte Elektrolytstörung", "herzrhythmus_23": "Wurde ein Gerät/Implantat alarmiert", "herzrhythmus_24": "Ist der Rhythmus unregelmäßig wahrnehmbar", "herzrhythmus_25": "Ist der Zustand aktuell stabil", "herzrhythmus_26": "Wie entwickelt sich das Ereignis", "hitze_01": "Besteht eine deutlich erhöhte Körpertemperatur oder Überwärmung", "hitze_02": "Besteht Bewusstseinsstörung", "hitze_03": "Bestehen Krampfanfälle", "hitze_04": "Bestehen starke Kopfschmerzen", "hitze_05": "Ist die Haut ungewöhnlich heiß", "hitze_06": "Besteht starke Schwäche oder Kollapsneigung", "hitze_07": "Besteht starke Verwirrtheit", "hitze_08": "War die Person längere Zeit Hitze ausgesetzt", "hitze_09": "War die Person körperlich stark belastet", "hitze_10": "Besteht eine relevante Vorerkrankung", "hitze_11": "Wurden ausreichend Getränke aufgenommen", "hitze_12": "Bestehen Erbrechen oder Durchfall", "hitze_13": "Bestehen Muskelkrämpfe", "hitze_14": "Bestehen Schüttelfrost oder Unterkühlung", "hitze_15": "War die Person Kälte/Nässe ausgesetzt", "hitze_16": "Ist die Haut auffällig blass oder blau", "hitze_17": "Bestehen Atemprobleme", "hitze_18": "Bestehen Brustschmerzen", "hitze_19": "Besteht eine mögliche Vergiftung", "hitze_20": "Ist eine starke Temperaturabweichung gemessen worden", "hitze_21": "Besteht bei einem Kind eine relevante Überwärmung/Unterkühlung", "hitze_22": "War die Person im Fahrzeug/geschlossenen Raum", "hitze_23": "Besteht eine Schwangerschaft", "hitze_24": "Besteht eine deutliche Verschlechterung", "hitze_25": "Ist die Ursache weiterhin vorhanden", "hitze_26": "Wie ist der Verlauf", "kollaps_01": "Ist die Person aktuell bewusstlos oder nicht ansprechbar", "kollaps_02": "Atmet die Person normal", "kollaps_03": "Gab es eine Ohnmacht/Kollaps", "kollaps_04": "Bestehen Brustschmerzen", "kollaps_05": "Bestehen Atemnot", "kollaps_06": "Bestehen Herzrhythmusstörungen", "kollaps_07": "Gab es einen Sturz beim Kollaps", "kollaps_08": "Bestehen Verletzungen nach dem Sturz", "kollaps_09": "Bestehen neurologische Auffälligkeiten", "kollaps_10": "Bestehen Krampfanfälle oder Zuckungen", "kollaps_11": "Ist Diabetes bekannt", "kollaps_12": "Wurde ein Blutzucker gemessen", "kollaps_13": "Bestehen Blutungen", "kollaps_14": "Besteht Fieber/Infekt", "kollaps_15": "Besteht Flüssigkeitsmangel oder starkes Erbrechen/Diarrhö", "kollaps_16": "Besteht eine Schwangerschaft oder kürzliche Geburt", "kollaps_17": "Ist eine Herzerkrankung bekannt", "kollaps_18": "Nimmt die Person Blutdruck-/Herzmedikamente", "kollaps_19": "Gab es das schon einmal", "kollaps_20": "War der Kollaps während Belastung", "kollaps_21": "Gab es Vorzeichen wie Schwindel/Übelkeit", "kollaps_22": "Ist die Person wieder vollständig wach", "kollaps_23": "Besteht eine anhaltende Verwirrtheit", "kollaps_24": "Besteht der Verdacht auf Vergiftung", "kollaps_25": "Ist der Zustand aktuell wieder schlechter geworden", "kollaps_26": "Wie ist der Verlauf", "kopf_01": "Ist der Kopfschmerz plötzlich und maximal stark aufgetreten", "kopf_02": "Bestehen neurologische Ausfälle", "kopf_03": "Bestehen Sprachstörungen", "kopf_04": "Bestehen Sehstörungen", "kopf_05": "Bestehen Lähmungen/Taubheitsgefühle", "kopf_06": "Bestehen Nackensteifigkeit", "kopf_07": "Besteht Fieber", "kopf_08": "Gab es einen Kopfstoß/Sturz", "kopf_09": "Besteht Bewusstseinsstörung", "kopf_10": "Bestehen Krampfanfälle", "kopf_11": "Bestehen Übelkeit/Erbrechen", "kopf_12": "Ist Migräne bekannt", "kopf_13": "Ist der Schmerz anders als bekannte Kopfschmerzen", "kopf_14": "Besteht eine Schwangerschaft oder kürzliche Geburt", "kopf_15": "Nimmt die Person Blutverdünner", "kopf_16": "Besteht hoher Blutdruck", "kopf_17": "Besteht eine bekannte Gefäßerkrankung", "kopf_18": "Besteht eine Vergiftungsexposition", "kopf_19": "Ist der Schmerz nach Belastung aufgetreten", "kopf_20": "Ist der Schmerz nach Husten/Pressen aufgetreten", "kopf_21": "Besteht Licht-/Lärmempfindlichkeit", "kopf_22": "Besteht eine neue Wesensveränderung", "kopf_23": "Besteht Schwindel/Gleichgewichtsstörung", "kopf_24": "Ist die Person aktuell ansprechbar", "kopf_25": "Wird der Kopfschmerz zunehmend stärker", "kopf_26": "Wie entwickelt sich der Kopfschmerz", "krampf_01": "Krampft die Person aktuell noch", "krampf_02": "Atmet die Person normal", "krampf_03": "Ist die Person nach dem Anfall wieder ansprechbar", "krampf_04": "Wie lange hat der Krampfanfall ungefähr gedauert", "krampf_05": "Gab es mehrere Anfälle hintereinander", "krampf_06": "Ist Epilepsie bekannt", "krampf_07": "Gab es einen Sturz/Kopfstoß", "krampf_08": "Bestehen Verletzungen", "krampf_09": "Besteht Fieber", "krampf_10": "Besteht eine mögliche Vergiftung", "krampf_11": "Ist Diabetes bekannt", "krampf_12": "Wurde ein Blutzucker gemessen", "krampf_13": "Besteht eine Schwangerschaft oder kürzliche Geburt", "krampf_14": "Bestehen neue neurologische Ausfälle", "krampf_15": "Bestehen starke Kopfschmerzen", "krampf_16": "Hat die Person Medikamente gegen Epilepsie", "krampf_17": "Wurde das Medikament eingenommen", "krampf_18": "Gab es Schlafmangel/Alkoholentzug oder einen möglichen Trigger", "krampf_19": "Ist die Person nach dem Anfall ungewöhnlich lange bewusstseinsgestört", "krampf_20": "Bestehen Atemprobleme nach dem Anfall", "krampf_21": "Bestehen weitere Betroffene mit ähnlichen Symptomen", "krampf_22": "Ist dies der erste bekannte Krampfanfall", "krampf_23": "Bestehen wiederholte Zuckungen ohne vollständige Erholung", "krampf_24": "Ist die Person aktuell stabil", "krampf_25": "Besteht eine relevante Vorerkrankung", "krampf_26": "Wie ist der Verlauf", "psyche_01": "Besteht aktuell eine Suizidabsicht oder droht Selbstverletzung", "psyche_02": "Ist bekannt, wie sich die Person selbst verletzen oder Suizid begehen möchte", "psyche_03": "Ist die Person aktuell allein", "psyche_04": "Besteht Fremdgefährdung", "psyche_05": "Ist die Person aggressiv oder stark erregt", "psyche_06": "Besteht eine akute psychotische Symptomatik", "psyche_07": "Hört oder sieht die Person Dinge, die andere nicht wahrnehmen", "psyche_08": "Besteht starke Verwirrtheit", "psyche_11": "Bestehen körperliche Beschwerden zusätzlich", "psyche_12": "Besteht eine bekannte psychische Erkrankung", "psyche_13": "Ist eine psychiatrische Behandlung bekannt", "psyche_14": "Gibt es einen aktuellen Auslöser/Konflikt", "psyche_15": "Hat sich der Zustand plötzlich verändert", "psyche_16": "Ist die Person zugänglich für Gespräch", "psyche_17": "Sind Waffen oder gefährliche Gegenstände erreichbar", "psyche_18": "Sind Kinder/andere gefährdete Personen vor Ort", "psyche_19": "Besteht eine konkrete Zeit-/Ortsangabe für eine Selbstgefährdung", "psyche_20": "Besteht eine Vergiftungs-/Überdosierungsmöglichkeit", "psyche_21": "Bestehen Bewusstseinsstörungen", "psyche_22": "Bestehen Krampfanfälle", "psyche_23": "Bestehen Atemprobleme", "psyche_24": "Bestehen Brustschmerzen", "psyche_25": "Ist die Lage aktuell eskalierend", "psyche_26": "Wie entwickelt sich die Situation", "schmerz_01": "Ist der Schmerz aktuell stark oder sehr stark", "schmerz_02": "Begann der Schmerz plötzlich", "schmerz_03": "Ist der Schmerz neu oder ungewöhnlich", "schmerz_04": "Bestehen gleichzeitig Atemnot", "schmerz_05": "Bestehen Brustschmerzen", "schmerz_06": "Bestehen Bauchschmerzen", "schmerz_07": "Bestehen neurologische Auffälligkeiten", "schmerz_08": "Bestehen Kreislaufprobleme", "schmerz_09": "Bestehen Fieber/Infektzeichen", "schmerz_10": "Gab es einen Unfall/Trauma", "schmerz_11": "Ist eine Schwangerschaft möglich", "schmerz_12": "Besteht eine bekannte relevante Vorerkrankung", "schmerz_13": "Wurde bereits ein Schmerzmittel genommen", "schmerz_14": "Hat sich der Schmerz trotz Maßnahmen verstärkt", "schmerz_15": "Bestehen Blutungen", "schmerz_16": "Bestehen Erbrechen/Übelkeit", "schmerz_17": "Bestehen Probleme beim Wasserlassen", "schmerz_18": "Bestehen Bewegungseinschränkungen", "schmerz_19": "Bestehen Taubheit/Kraftverlust", "schmerz_20": "Bestehen Hautveränderungen", "schmerz_21": "Besteht ein bekannter chronischer Schmerz", "schmerz_22": "Ist der Schmerz bei Belastung stärker", "schmerz_23": "Ist der Schmerz atemabhängig", "schmerz_24": "Ist der Schmerz kolikartig", "schmerz_25": "Ist der Schmerz lokal begrenzt", "schmerz_26": "Wie entwickelt sich der Schmerz", "unklar_01": "Ist die Person aktuell wach und ansprechbar", "unklar_02": "Kann die Person sprechen", "unklar_03": "Atmet die Person normal", "unklar_04": "Bestehen sichtbare Verletzungen", "unklar_05": "Bestehen Blutungen", "unklar_06": "Bestehen Atemprobleme", "unklar_07": "Bestehen Brustschmerzen", "unklar_08": "Bestehen Bauchschmerzen", "unklar_09": "Bestehen neurologische Auffälligkeiten", "unklar_10": "Bestehen Krampfanfälle", "unklar_11": "Besteht eine Vergiftungsmöglichkeit", "unklar_12": "Besteht ein Unfallgeschehen", "unklar_13": "Besteht Feuer/Rauch/Gefahrstoffkontakt", "unklar_14": "Sind mehrere Personen betroffen", "unklar_15": "Ist die Ursache weiterhin unbekannt", "unklar_16": "Besteht eine akute Verschlechterung", "unklar_17": "Ist der Aufenthaltsort sicher", "unklar_18": "Bestehen weitere Gefahren für Helfer", "unklar_19": "Ist eine Person eingeschlossen/eingeklemmt", "unklar_20": "Besteht eine mögliche psychische Krise", "unklar_21": "Besteht eine Schwangerschaftsmöglichkeit", "unklar_22": "Besteht eine relevante Vorerkrankung", "unklar_23": "Wurde Alkohol/Drogenkonsum beobachtet", "unklar_24": "Wurde eine unbekannte Substanz aufgenommen", "unklar_25": "Bestehen mehrere ähnlich erkrankte Personen", "unklar_26": "Wie ist die Situation aktuell", "vergiftung_01": "Wurde eine Substanz aufgenommen/eingeatmet/über die Haut aufgenommen", "vergiftung_02": "Ist die Substanz bekannt", "vergiftung_03": "Ist die Menge ungefähr bekannt", "vergiftung_04": "Ist der Aufnahmezeitpunkt bekannt", "vergiftung_05": "Bestehen Bewusstseinsstörungen", "vergiftung_06": "Bestehen Atemprobleme", "vergiftung_07": "Bestehen Krampfanfälle", "vergiftung_08": "Bestehen Erbrechen oder Bauchbeschwerden", "vergiftung_09": "Bestehen Herzrhythmus-/Kreislaufprobleme", "vergiftung_10": "Bestehen auffällige Pupillen oder Sehstörungen", "vergiftung_11": "Bestehen Halluzinationen/Verwirrtheit", "vergiftung_12": "Besteht eine Pilzaufnahme", "vergiftung_13": "Wurde Fliegen-/Pantherpilz oder ein unbekannter Pilz gegessen", "vergiftung_14": "Bestehen nach Pilzaufnahme Schwindel, Halluzinationen, Unruhe oder starke Müdigkeit", "vergiftung_15": "Besteht eine Medikamentenüberdosierung", "vergiftung_16": "Besteht Drogenkonsum", "vergiftung_17": "Besteht Alkoholintoxikation", "vergiftung_18": "Besteht Kohlenmonoxid-/Rauchgasverdacht", "vergiftung_19": "Sind weitere Personen betroffen", "vergiftung_20": "Ist der Kontakt mit der Substanz beendet", "vergiftung_21": "Liegt die Verpackung/Produktinformation vor", "vergiftung_22": "Bestehen Haut-/Augenkontakte", "vergiftung_23": "Bestehen Verätzungszeichen", "vergiftung_24": "Ist die Person nach der Aufnahme kollabiert", "vergiftung_25": "Besteht eine Schwangerschaft", "vergiftung_26": "Wie entwickelt sich die Vergiftungssymptomatik", "verletzung_01": "Ist eine Person verletzt", "verletzung_02": "Ist die Verletzung lebensbedrohlich wirkend", "verletzung_03": "Besteht eine starke Blutung", "verletzung_04": "Bestehen Atemprobleme", "verletzung_05": "Bestehen Bewusstseinsstörungen", "verletzung_06": "Gab es einen Kopfstoß", "verletzung_07": "Bestehen neurologische Ausfälle", "verletzung_08": "Besteht eine sichtbare Fehlstellung", "verletzung_09": "Ist eine Extremität nicht normal beweglich", "verletzung_10": "Bestehen Taubheit/Kribbeln oder Kraftverlust", "verletzung_11": "Ist die Extremität blass/blau/kalt", "verletzung_12": "Bestehen starke Schmerzen", "verletzung_13": "Besteht eine offene Wunde", "verletzung_14": "Besteht ein Fremdkörper", "verletzung_15": "Gab es einen Sturz aus größerer Höhe", "verletzung_16": "Gab es einen Verkehrsunfall", "verletzung_17": "Gab es einen Stromunfall", "verletzung_18": "Gab es eine Verbrennung/Verätzung", "verletzung_19": "Besteht eine mögliche Wirbelsäulenverletzung", "verletzung_20": "Besteht eine mögliche Beckenverletzung", "verletzung_21": "Besteht eine Schwangerschaft", "verletzung_22": "Ist die Person eingeklemmt/eingeschlossen", "verletzung_23": "Bestehen mehrere Verletzte", "verletzung_24": "Wurde bereits Erste Hilfe geleistet", "verletzung_25": "Hat sich der Zustand verschlechtert", "verletzung_26": "Wie entwickelt sich die Verletzungssituation", "arbeitsunfall_01": "Ist die Person bei einem Arbeits-/Betriebs-/Schulunfall verletzt worden", "arbeitsunfall_02": "Besteht akute Lebensgefahr", "arbeitsunfall_03": "Bestehen starke Blutungen", "arbeitsunfall_04": "Bestehen Atemprobleme", "arbeitsunfall_05": "Bestehen Bewusstseinsstörungen", "arbeitsunfall_06": "Besteht Einklemmung/Einschluss", "arbeitsunfall_07": "Besteht Gefahr durch Maschinen/Anlagen", "arbeitsunfall_08": "Ist elektrische Energie beteiligt", "arbeitsunfall_09": "Sind Gefahrstoffe/Chemikalien beteiligt", "arbeitsunfall_10": "Besteht Absturz-/Sturzgefahr", "arbeitsunfall_11": "Bestehen Kopf-/Wirbelsäulenverletzungen", "arbeitsunfall_12": "Bestehen starke Schmerzen", "arbeitsunfall_13": "Bestehen Verbrennungen/Verätzungen", "arbeitsunfall_14": "Bestehen neurologische Ausfälle", "arbeitsunfall_15": "Besteht eine sichtbare Fehlstellung", "arbeitsunfall_16": "Bestehen mehrere Verletzte", "arbeitsunfall_17": "Ist die Gefahrenquelle abgeschaltet/gesichert", "arbeitsunfall_18": "Sind weitere Personen gefährdet", "arbeitsunfall_19": "Bestehen Rauch/Gas/Dämpfe", "arbeitsunfall_20": "Besteht Absturz aus Höhe", "arbeitsunfall_21": "Besteht Quetsch-/Einklemmmechanismus", "arbeitsunfall_22": "Besteht Stromdurchtritt/-kontakt", "arbeitsunfall_23": "Besteht Kontakt mit heißem Material", "arbeitsunfall_24": "Besteht eine Maschinenverletzung", "arbeitsunfall_25": "Ist der Rettungsweg frei", "arbeitsunfall_26": "Wie entwickelt sich die Lage", "bauch_ileus_1": "Welche Aussage passt zum Stuhlgang/Windabgang", "bauch_ileus_2": "Besteht stark aufgeblähter Bauch", "bauch_ileus_3": "Ist das Erbrechen wiederholt oder fäkal wirkend", "bauch_ileus_4": "Gab es frühere Bauchoperationen", "bauch_ileus_5": "Besteht ein bekannter Leisten-/Narbenbruch", "bauch_ileus_6": "Sind die Schmerzen kolikartig und wellenförmig", "bauch_ileus_7": "Besteht der Verdacht auf Ileus/Darmverschluss", "bauch_ileus_8": "Besteht nach sehr großer Menge Orangen/Mandarinen eine ausgeprägte Obstipation oder Bauchdistension", "bauch_ileus_9": "Wurde bereits ein Abführmittel eingenommen", "bauch_ileus_10": "Hat sich der Zustand seit Beginn deutlich verschlechtert", "vergiftung_pantherina_1": "Wann wurden Pilze ungefähr gegessen", "vergiftung_pantherina_2": "Handelte es sich möglicherweise um Fliegenpilz/Pantherpilz", "vergiftung_pantherina_3": "Bestehen Schwindel, Verwirrtheit oder Halluzinationen", "vergiftung_pantherina_4": "Bestehen wechselnde Unruhe und Müdigkeit/Benommenheit", "vergiftung_pantherina_5": "Bestehen Zuckungen/Krampfanfälle", "vergiftung_pantherina_6": "Sind die Pupillen auffällig weit oder besteht Sehstörung", "vergiftung_pantherina_7": "Besteht Atemdepression oder ungewöhnlich langsame Atmung", "vergiftung_pantherina_8": "Bestehen Übelkeit/Erbrechen/Bauchbeschwerden", "vergiftung_pantherina_9": "Sind Pilzreste oder Verpackung vorhanden", "vergiftung_pantherina_10": "Sind weitere Personen nach derselben Mahlzeit betroffen", "allergie_sub": "Was war der wahrscheinlichste Auslöser", "atem_sub": "Welche Atemsituation steht im Vordergrund", "bauch_sub": "Welcher Bereich steht im Vordergrund", "bewusstsein_sub": "Welche Bewusstseinsveränderung steht im Vordergrund", "brust_sub": "Welcher Brustschmerzcharakter passt am ehesten", "erkrankung_sub": "Welche Beschwerden stehen im Vordergrund", "geburt_sub": "Welche geburtshilfliche Situation steht im Vordergrund", "neuro_sub": "Welches neurologische Leitsymptom steht im Vordergrund", "herzrhythmus_sub": "Welche Rhythmusstörung wird beschrieben", "hitze_sub": "Welches Problem steht im Vordergrund", "kollaps_sub": "Wie wird das Ereignis beschrieben", "kopf_sub": "Welcher Kopfschmerztyp wird beschrieben", "krampf_sub": "Welche Krampfsituation liegt vor", "psyche_sub": "Welche Situation steht im Vordergrund", "schmerz_sub": "Wo befindet sich der Schmerz hauptsächlich", "unklar_sub": "Was lässt sich aktuell am ehesten einordnen", "verletzung_sub": "Welche Verletzungsart steht im Vordergrund", "arbeitsunfall_sub": "Welche Unfallart steht im Vordergrund", "allergie_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "allergie_t1_2": "Begann das Problem plötzlich", "allergie_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "allergie_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "allergie_t2_2": "Begann das Problem plötzlich", "allergie_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "allergie_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "allergie_t3_2": "Begann das Problem plötzlich", "allergie_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "allergie_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "allergie_t4_2": "Begann das Problem plötzlich", "allergie_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "allergie_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "allergie_t5_2": "Begann das Problem plötzlich", "allergie_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "atem_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "atem_t1_2": "Begann das Problem plötzlich", "atem_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "atem_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "atem_t2_2": "Begann das Problem plötzlich", "atem_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "atem_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "atem_t3_2": "Begann das Problem plötzlich", "atem_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "atem_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "atem_t4_2": "Begann das Problem plötzlich", "atem_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "atem_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "atem_t5_2": "Begann das Problem plötzlich", "atem_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "atem_t6_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "atem_t6_2": "Begann das Problem plötzlich", "atem_t6_3": "Hat sich der Zustand seit Beginn verschlechtert", "bauch_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "bauch_t1_2": "Begann das Problem plötzlich", "bauch_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "bauch_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "bauch_t2_2": "Begann das Problem plötzlich", "bauch_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "bauch_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "bauch_t3_2": "Begann das Problem plötzlich", "bauch_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "bauch_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "bauch_t4_2": "Begann das Problem plötzlich", "bauch_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "bauch_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "bauch_t5_2": "Begann das Problem plötzlich", "bauch_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "bauch_t6_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "bauch_t6_2": "Begann das Problem plötzlich", "bauch_t6_3": "Hat sich der Zustand seit Beginn verschlechtert", "bauch_t7_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "bauch_t7_2": "Begann das Problem plötzlich", "bauch_t7_3": "Hat sich der Zustand seit Beginn verschlechtert", "bewusstsein_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "bewusstsein_t1_2": "Begann das Problem plötzlich", "bewusstsein_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "bewusstsein_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "bewusstsein_t2_2": "Begann das Problem plötzlich", "bewusstsein_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "bewusstsein_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "bewusstsein_t3_2": "Begann das Problem plötzlich", "bewusstsein_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "bewusstsein_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "bewusstsein_t4_2": "Begann das Problem plötzlich", "bewusstsein_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "bewusstsein_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "bewusstsein_t5_2": "Begann das Problem plötzlich", "bewusstsein_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "brust_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "brust_t1_2": "Begann das Problem plötzlich", "brust_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "brust_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "brust_t2_2": "Begann das Problem plötzlich", "brust_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "brust_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "brust_t3_2": "Begann das Problem plötzlich", "brust_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "brust_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "brust_t4_2": "Begann das Problem plötzlich", "brust_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "brust_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "brust_t5_2": "Begann das Problem plötzlich", "brust_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "erkrankung_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "erkrankung_t1_2": "Begann das Problem plötzlich", "erkrankung_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "erkrankung_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "erkrankung_t2_2": "Begann das Problem plötzlich", "erkrankung_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "erkrankung_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "erkrankung_t3_2": "Begann das Problem plötzlich", "erkrankung_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "erkrankung_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "erkrankung_t4_2": "Begann das Problem plötzlich", "erkrankung_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "erkrankung_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "erkrankung_t5_2": "Begann das Problem plötzlich", "erkrankung_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "geburt_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "geburt_t1_2": "Begann das Problem plötzlich", "geburt_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "geburt_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "geburt_t2_2": "Begann das Problem plötzlich", "geburt_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "geburt_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "geburt_t3_2": "Begann das Problem plötzlich", "geburt_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "geburt_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "geburt_t4_2": "Begann das Problem plötzlich", "geburt_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "geburt_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "geburt_t5_2": "Begann das Problem plötzlich", "geburt_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "geburt_t6_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "geburt_t6_2": "Begann das Problem plötzlich", "geburt_t6_3": "Hat sich der Zustand seit Beginn verschlechtert", "neuro_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "neuro_t1_2": "Begann das Problem plötzlich", "neuro_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "neuro_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "neuro_t2_2": "Begann das Problem plötzlich", "neuro_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "neuro_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "neuro_t3_2": "Begann das Problem plötzlich", "neuro_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "neuro_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "neuro_t4_2": "Begann das Problem plötzlich", "neuro_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "neuro_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "neuro_t5_2": "Begann das Problem plötzlich", "neuro_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "neuro_t6_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "neuro_t6_2": "Begann das Problem plötzlich", "neuro_t6_3": "Hat sich der Zustand seit Beginn verschlechtert", "neuro_t7_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "neuro_t7_2": "Begann das Problem plötzlich", "neuro_t7_3": "Hat sich der Zustand seit Beginn verschlechtert", "herzrhythmus_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "herzrhythmus_t1_2": "Begann das Problem plötzlich", "herzrhythmus_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "herzrhythmus_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "herzrhythmus_t2_2": "Begann das Problem plötzlich", "herzrhythmus_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "herzrhythmus_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "herzrhythmus_t3_2": "Begann das Problem plötzlich", "herzrhythmus_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "herzrhythmus_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "herzrhythmus_t4_2": "Begann das Problem plötzlich", "herzrhythmus_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "herzrhythmus_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "herzrhythmus_t5_2": "Begann das Problem plötzlich", "herzrhythmus_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "hitze_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "hitze_t1_2": "Begann das Problem plötzlich", "hitze_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "hitze_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "hitze_t2_2": "Begann das Problem plötzlich", "hitze_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "hitze_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "hitze_t3_2": "Begann das Problem plötzlich", "hitze_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "hitze_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "hitze_t4_2": "Begann das Problem plötzlich", "hitze_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "hitze_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "hitze_t5_2": "Begann das Problem plötzlich", "hitze_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "kollaps_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "kollaps_t1_2": "Begann das Problem plötzlich", "kollaps_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "kollaps_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "kollaps_t2_2": "Begann das Problem plötzlich", "kollaps_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "kollaps_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "kollaps_t3_2": "Begann das Problem plötzlich", "kollaps_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "kollaps_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "kollaps_t4_2": "Begann das Problem plötzlich", "kollaps_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "kollaps_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "kollaps_t5_2": "Begann das Problem plötzlich", "kollaps_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "kopf_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "kopf_t1_2": "Begann das Problem plötzlich", "kopf_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "kopf_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "kopf_t2_2": "Begann das Problem plötzlich", "kopf_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "kopf_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "kopf_t3_2": "Begann das Problem plötzlich", "kopf_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "kopf_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "kopf_t4_2": "Begann das Problem plötzlich", "kopf_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "kopf_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "kopf_t5_2": "Begann das Problem plötzlich", "kopf_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "kopf_t6_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "kopf_t6_2": "Begann das Problem plötzlich", "kopf_t6_3": "Hat sich der Zustand seit Beginn verschlechtert", "krampf_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "krampf_t1_2": "Begann das Problem plötzlich", "krampf_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "krampf_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "krampf_t2_2": "Begann das Problem plötzlich", "krampf_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "krampf_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "krampf_t3_2": "Begann das Problem plötzlich", "krampf_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "krampf_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "krampf_t4_2": "Begann das Problem plötzlich", "krampf_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "krampf_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "krampf_t5_2": "Begann das Problem plötzlich", "krampf_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "psyche_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "psyche_t1_2": "Begann das Problem plötzlich", "psyche_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "psyche_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "psyche_t2_2": "Begann das Problem plötzlich", "psyche_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "psyche_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "psyche_t3_2": "Begann das Problem plötzlich", "psyche_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "psyche_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "psyche_t4_2": "Begann das Problem plötzlich", "psyche_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "psyche_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "psyche_t5_2": "Begann das Problem plötzlich", "psyche_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "schmerz_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "schmerz_t1_2": "Begann das Problem plötzlich", "schmerz_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "schmerz_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "schmerz_t2_2": "Begann das Problem plötzlich", "schmerz_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "schmerz_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "schmerz_t3_2": "Begann das Problem plötzlich", "schmerz_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "schmerz_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "schmerz_t4_2": "Begann das Problem plötzlich", "schmerz_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "schmerz_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "schmerz_t5_2": "Begann das Problem plötzlich", "schmerz_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "schmerz_t6_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "schmerz_t6_2": "Begann das Problem plötzlich", "schmerz_t6_3": "Hat sich der Zustand seit Beginn verschlechtert", "unklar_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "unklar_t1_2": "Begann das Problem plötzlich", "unklar_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "unklar_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "unklar_t2_2": "Begann das Problem plötzlich", "unklar_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "unklar_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "unklar_t3_2": "Begann das Problem plötzlich", "unklar_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "unklar_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "unklar_t4_2": "Begann das Problem plötzlich", "unklar_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "unklar_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "unklar_t5_2": "Begann das Problem plötzlich", "unklar_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "verletzung_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "verletzung_t1_2": "Begann das Problem plötzlich", "verletzung_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "verletzung_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "verletzung_t2_2": "Begann das Problem plötzlich", "verletzung_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "verletzung_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "verletzung_t3_2": "Begann das Problem plötzlich", "verletzung_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "verletzung_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "verletzung_t4_2": "Begann das Problem plötzlich", "verletzung_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "verletzung_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "verletzung_t5_2": "Begann das Problem plötzlich", "verletzung_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "verletzung_t6_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "verletzung_t6_2": "Begann das Problem plötzlich", "verletzung_t6_3": "Hat sich der Zustand seit Beginn verschlechtert", "verletzung_t7_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "verletzung_t7_2": "Begann das Problem plötzlich", "verletzung_t7_3": "Hat sich der Zustand seit Beginn verschlechtert", "arbeitsunfall_t1_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "arbeitsunfall_t1_2": "Begann das Problem plötzlich", "arbeitsunfall_t1_3": "Hat sich der Zustand seit Beginn verschlechtert", "arbeitsunfall_t2_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "arbeitsunfall_t2_2": "Begann das Problem plötzlich", "arbeitsunfall_t2_3": "Hat sich der Zustand seit Beginn verschlechtert", "arbeitsunfall_t3_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "arbeitsunfall_t3_2": "Begann das Problem plötzlich", "arbeitsunfall_t3_3": "Hat sich der Zustand seit Beginn verschlechtert", "arbeitsunfall_t4_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "arbeitsunfall_t4_2": "Begann das Problem plötzlich", "arbeitsunfall_t4_3": "Hat sich der Zustand seit Beginn verschlechtert", "arbeitsunfall_t5_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "arbeitsunfall_t5_2": "Begann das Problem plötzlich", "arbeitsunfall_t5_3": "Hat sich der Zustand seit Beginn verschlechtert", "arbeitsunfall_t6_1": "Bestehen aktuell starke Beschwerden in diesem Bereich", "arbeitsunfall_t6_2": "Begann das Problem plötzlich", "arbeitsunfall_t6_3": "Hat sich der Zustand seit Beginn verschlechtert", "verdachtsdiagnose": "Welche Verdachtsdiagnose / vermutete Ursache soll übernommen werden", "blut_ogib_01": "Ist der Stuhl schwarz/teerartig", "blut_ogib_02": "Bestehen Oberbauchschmerzen", "blut_ogib_03": "Besteht eine bekannte Magenerkrankung", "blut_ogib_04": "Besteht eine bekannte Leberzirrhose", "blut_ogib_05": "Sind Ösophagus-/Magenvarizen bekannt", "blut_ogib_06": "Gab es starkes Würgen/Erbrechen vor Blutbeginn", "blut_ogib_07": "Nimmt die Person Blutverdünner", "blut_ogib_08": "Bestehen Schwindel/Kollapszeichen", "blut_ogib_09": "Ist die Blutung aktuell zunehmend", "blut_ogib_10": "Gab es eine frühere obere GI-Blutung", "blut_ugib_01": "Ist das Blut hellrot oder dunkelrot", "blut_ugib_02": "Bestehen Unterbauchschmerzen", "blut_ugib_03": "Sind Divertikel bekannt", "blut_ugib_04": "Ist eine chronische Darmerkrankung bekannt", "blut_ugib_05": "Bestehen Hämorrhoiden", "blut_ugib_06": "Bestehen kolikartige Schmerzen", "blut_ugib_07": "Nimmt die Person Blutverdünner", "blut_ugib_08": "Bestehen Kreislaufprobleme", "blut_ugib_09": "Ist die Blutung zunehmend", "blut_ugib_10": "Gab es frühere Darmblutungen", "blut_hematem_01": "Ist das Blut hellrot", "blut_hematem_02": "Ist das Erbrochene kaffeesatzartig/dunkel", "blut_hematem_03": "Bestehen Oberbauchschmerzen", "blut_hematem_04": "Besteht eine Lebererkrankung", "blut_hematem_05": "Sind Varizen bekannt", "blut_hematem_06": "Gab es starkes Würgen vor der Blutung", "blut_hematem_07": "Nimmt die Person Blutverdünner", "blut_hematem_08": "Bestehen Schwindel/Kollapszeichen", "blut_hematem_09": "Ist die Blutung noch aktiv", "blut_hematem_10": "Gab es eine frühere Blutung", "blut_anal_01": "Ist das Blut hellrot", "blut_anal_02": "Bestehen Schmerzen beim Stuhlgang", "blut_anal_03": "Sind Hämorrhoiden bekannt", "blut_anal_04": "Bestehen starke Bauchschmerzen", "blut_anal_05": "Ist die Blutmenge größer als wenige Tropfen", "blut_anal_06": "Ist die Blutung wiederholt", "blut_anal_07": "Nimmt die Person Blutverdünner", "blut_anal_08": "Besteht Fieber", "blut_anal_09": "Ist eine Darmerkrankung bekannt", "blut_anal_10": "Besteht zusätzlich schwarzer Stuhl", "blut_gyn_01": "Besteht eine Schwangerschaftsmöglichkeit", "blut_gyn_02": "Ist die Blutung stärker als eine normale Regelblutung", "blut_gyn_03": "Bestehen Unterbauchschmerzen", "blut_gyn_04": "Bestehen Wehen", "blut_gyn_05": "Ist eine kürzliche Geburt/Fehlgeburt bekannt", "blut_gyn_06": "Bestehen Schwindel/Kollapszeichen", "blut_gyn_07": "Besteht eine bekannte gynäkologische Erkrankung", "blut_gyn_08": "Nimmt die Person Blutverdünner", "blut_gyn_09": "Besteht Fieber", "blut_gyn_10": "Ist die Blutung zunehmend", "blut_uro_01": "Ist Blut im Urin sichtbar", "blut_uro_02": "Bestehen Schmerzen beim Wasserlassen", "blut_uro_03": "Bestehen Flanken-/Nierenschmerzen", "blut_uro_04": "Besteht Fieber", "blut_uro_05": "Ist eine Nierenerkrankung bekannt", "blut_uro_06": "Sind Blutgerinnsel im Urin sichtbar", "blut_uro_07": "Besteht ein Harnkatheter", "blut_uro_08": "Trat die Blutung nach einem Eingriff auf", "blut_uro_09": "Nimmt die Person Blutverdünner", "blut_uro_10": "Besteht eine Harnverhaltung", "blut_hno_01": "Ist es eine Nasenblutung", "blut_hno_02": "Besteht eine starke Rachenblutung", "blut_hno_03": "Bestehen Atemprobleme", "blut_hno_04": "Bestehen Schluckprobleme", "blut_hno_05": "Ist die Blutung weiterhin aktiv", "blut_hno_06": "Gab es eine Gesichts-/Halsverletzung", "blut_hno_07": "Nimmt die Person Blutverdünner", "blut_hno_08": "Besteht eine Gerinnungsstörung", "blut_hno_09": "Bestehen Schwindel/Kollapszeichen", "blut_hno_10": "Ist Blut in den Atemwegen", "blut_varizen_01": "Blutet eine sichtbare Beinvarize", "blut_varizen_02": "Ist die Blutung durch Druck kontrollierbar", "blut_varizen_03": "Ist eine ausgeprägte Varikose bekannt", "blut_varizen_04": "Nimmt die Person Blutverdünner", "blut_varizen_05": "Bestehen Schwindel/Kollapszeichen", "blut_varizen_06": "Ist die Blutung wiederholt aufgetreten", "blut_varizen_07": "Gab es schon frühere Varizenblutungen", "blut_varizen_08": "Ist die Blutungsstelle gut erreichbar", "blut_varizen_09": "Ist die Blutung trotz Druck zunehmend", "blut_varizen_10": "Bestehen weitere blutende Varizen", "blut_sonst_01": "Kommt die Blutung aus einem Shunt oder Katheter", "blut_sonst_02": "Ist der Zugang herausgerutscht/beschädigt", "blut_sonst_03": "Ist die Blutung durch Druck kontrollierbar", "blut_sonst_04": "Bestehen Kreislaufprobleme", "blut_sonst_05": "Nimmt die Person Blutverdünner", "blut_sonst_06": "Besteht eine Dialysebehandlung", "blut_sonst_07": "Ist eine Gerinnungsstörung bekannt", "blut_sonst_08": "Ist die Blutung wiederholt", "blut_sonst_09": "Besteht eine Entzündung an der Stelle", "blut_sonst_10": "Ist der Zugang weiterhin in Funktion", "vergiftung_sub": "Welche Vergiftung/Exposition steht im Vordergrund", "vergiftung_pilz_01": "Begannen die Beschwerden innerhalb weniger Stunden nach der Pilzmahlzeit", "vergiftung_pilz_02": "Wurden Fliegenpilz/Pantherpilz oder eine ähnliche Amanita-Art vermutet", "vergiftung_pilz_03": "Bestehen Schwindel, Verwirrtheit oder Halluzinationen", "vergiftung_pilz_04": "Wechseln Unruhe und starke Müdigkeit/Benommenheit", "vergiftung_pilz_05": "Bestehen Zuckungen oder Krampfanfälle", "vergiftung_pilz_06": "Bestehen auffällig weite Pupillen oder Sehstörungen", "vergiftung_pilz_07": "Ist die Atmung auffällig langsam oder oberflächlich", "vergiftung_pilz_08": "Sind weitere Personen nach derselben Pilzmahlzeit betroffen", "vergiftung_pilz_09": "Ist die Pilzart bzw. der Pilzrest bekannt", "vergiftung_pilz_10": "Sind Pilzreste, Verpackung oder Fotos vorhanden", "pantherina_01": "Begannen die Beschwerden innerhalb weniger Stunden nach der Pilzmahlzeit", "pantherina_02": "Wurden Fliegenpilz/Pantherpilz oder ähnliche Amanita-Arten vermutet", "pantherina_03": "Bestehen Schwindel, Verwirrtheit oder Halluzinationen", "pantherina_04": "Wechseln Unruhe und starke Müdigkeit/Benommenheit", "pantherina_05": "Bestehen Myoklonien/Zuckungen oder Krämpfe", "pantherina_06": "Bestehen auffällig weite Pupillen oder Doppelbilder", "pantherina_07": "Ist die Atmung auffällig langsam oder oberflächlich", "pantherina_08": "Sind weitere Personen nach derselben Pilzmahlzeit betroffen", "bauch_ileus_01": "Können noch Winde abgehen", "bauch_ileus_02": "Ist seit längerer Zeit kein Stuhlgang mehr möglich", "bauch_ileus_03": "Ist der Bauch deutlich gebläht oder gespannt", "bauch_ileus_04": "Bestehen wellenförmige/kolikartige Schmerzen", "bauch_ileus_05": "Besteht wiederholtes Erbrechen", "bauch_ileus_06": "Gab es frühere Bauchoperationen", "bauch_ileus_07": "Ist ein Leisten-/Narbenbruch bekannt", "bauch_ileus_08": "Besteht eine ausgeprägte Verstopfung nach sehr großer Obstmenge wie Orangen/Mandarinen", "bauch_ileus_09": "Besteht der Verdacht auf einen Darmverschluss (Ileus)", "erkrankung_typ": "Welche Erkrankung bzw. welches Beschwerdebild liegt vor", "erkrankung_bd_01": "Wurde bereits ein Blutdruck gemessen", "erkrankung_bd_02": "Welcher Blutdruckbereich wurde gemessen", "erkrankung_bd_03": "Ist der Blutdruckwert bzw. die Blutdruckstörung bereits bekannt", "erkrankung_bd_04": "Bestehen gleichzeitig starke Kopfschmerzen, Sehstörungen, Brustschmerzen, Atemnot oder neurologische Auffälligkeiten", "erkrankung_bd_05": "Nimmt die Person Blutdruck- oder Herzmedikamente", "erkrankung_bd_06": "Wurden die Medikamente wie verordnet eingenommen", "erkrankung_bd_07": "Bestehen Schwindel, Schwäche oder Kollapsneigung", "erkrankung_dm_01": "Welche Diabetes-Situation liegt vor", "erkrankung_dm_02": "Wurde der Blutzucker gemessen", "erkrankung_dm_03": "Wurde der Blutzucker gemessen", "erkrankung_dm_04": "Welcher Blutzuckerbereich wurde gemessen", "erkrankung_dm_05": "Welcher Blutzuckerbereich wurde gemessen", "erkrankung_dm_06": "Ist die Person ungewöhnlich apathisch, teilnahmslos oder schwer weckbar", "erkrankung_dm_07": "Ist die Person verwirrt, sehr schläfrig oder bewusstseinsgetrübt", "erkrankung_dm_08": "Bestehen Zittern, Kaltschweißigkeit, Heißhunger oder ausgeprägte Schwäche", "erkrankung_dm_09": "Bestehen starker Durst oder häufiges Wasserlassen", "erkrankung_dm_10": "Bestehen Übelkeit, Erbrechen oder Bauchschmerzen", "erkrankung_dm_11": "Ist eine Insulintherapie bekannt", "erkrankung_dm_12": "Wurde Insulin oder ein Diabetesmedikament heute bereits angewendet", "erkrankung_dm_13": "Kann die Person selbstständig trinken und schlucken", "erkrankung_Allergie / Hautausschlag_allergie1": "Gab es einen möglichen Auslöser wie Nahrung, Medikament oder Stich", "erkrankung_Durchfall_diarr1": "Kann die Person ausreichend trinken", "erkrankung_Erbrechen / Übelkeit_vomit1": "Kann die Person Flüssigkeit bei sich behalten", "erkrankung_Fieber_fever1": "Wie hoch ist die gemessene Körpertemperatur", "erkrankung_Fieber_fever2": "Sind Hände und Füße warm oder kalt", "erkrankung_Fieber_fever3": "Friert die Person oder besteht Schüttelfrost", "erkrankung_Fieber_fever4": "Leidet die Person deutlich unter dem Fieber oder wirkt sie deutlich beeinträchtigt", "erkrankung_Fieber_fever5": "Kann die Person ausreichend trinken bzw. Flüssigkeit bei sich behalten", "erkrankung_Fieber_fever6": "Bestehen Atemnot oder auffällige Atmung", "erkrankung_Fieber_fever7": "Ist die Person wach, ansprechbar und altersentsprechend orientiert", "erkrankung_Fieber_fever8": "Bestehen auffällige Hautveränderungen, punktförmige Einblutungen oder eine ungewöhnliche Hautfarbe", "erkrankung_Fieber_fever9": "Gab es einen Krampfanfall oder ungewöhnliche Zuckungen im Zusammenhang mit dem Fieber", "erkrankung_Fieber_fever10": "Wie lange besteht das Fieber ungefähr", "erkrankung_Grippe / Erkältung_cold1": "Besteht hohes Fieber oder Schüttelfrost", "erkrankung_Harnverhalt_urine1": "Ist ein Harnkatheter vorhanden", "erkrankung_Hyperventilation_hyper1": "Ist die Person stark ängstlich oder panisch", "erkrankung_Infektionskrankheiten_infection1": "Bestehen Atemnot oder Kreislaufprobleme", "erkrankung_Schwindel_dizzy1": "Bestehen zusätzlich neue Sprach-, Seh-, Gesichts- oder Lähmungszeichen", "erkrankung_Medizinische Hilfeleistung / sonstige Erkrankung_other1": "Bestehen aktuell Atemnot, Brustschmerz, Bewusstseinsstörung oder starke Schmerzen", "erkrankung_apathie_01": "Wirkt die Person ungewöhnlich apathisch, teilnahmslos oder deutlich verändert", "erkrankung_apathie_02": "Ist die Person nur schwer weckbar oder nicht zuverlässig ansprechbar", "hitze_27": "Bestehen / haben Sie Brustschmerzen", "hitze_28": "Bekommt er/sie genügend Luft, um normal zu sprechen", "hitze_29": "Ist er/sie anders als sonst oder reagiert langsam", "kollaps_27": "Bekommt er/sie genügend Luft, um normal zu sprechen", "kollaps_28": "Hat er/sie Brustschmerzen", "kollaps_29": "Bekommt er/sie genügend Luft, um normal zu sprechen", "kollaps_30": "Hat er/sie gekrampft", "kollaps_31": "Liegt ein Diabetes vor", "kollaps_32": "Wie lange gehen die Beschwerden", "kollaps_33": "Ist der Blutzucker bekannt bzw. wurde er gemessen", "kollaps_34": "Ist die Person nach der Messung bzw. nach den Diabetes-Beschwerden wach und ansprechbar", "kopf_27": "Haben die Schmerzen plötzlich / schlagartig begonnen", "kopf_28": "Haben Sie öfter mal Kopfschmerzen", "kopf_29": "Ist die Person frei zugänglich", "kopf_30": "Bekommt er/sie genug Luft und kann normal sprechen", "kopf_31": "Hat er/sie geklappt / ist er/sie kollabiert", "kopf_32": "Ist die Person verwirrt oder wirkt sie ungewöhnlich / verändert", "krampf_27": "Krampft er/sie immer noch", "krampf_28": "Hat er/sie in den letzten Stunden weitere Krampfanfälle gehabt", "krampf_29": "Ist er/sie jetzt wach", "krampf_30": "Bekommt er/sie genügend Luft, um normal zu sprechen", "krampf_31": "Ist die Person frei zugänglich", "krampf_32": "Kontrolle der Atmung möglich / erfolgt", "psyche_27": "Hat er/sie etwas angedeutet", "psyche_28": "Wie will sich der Patient umbringen", "zugang_01": "Ist die Person frei zugänglich", "zugang_02": "Warum ist der Patient nicht frei zugänglich", "verletzung_v49_mechanismus": "Wie kam es zu der Verletzung", "verletzung_v49_lokalisation": "Wo befindet sich die Verletzung hauptsächlich", "verletzung_v49_tierart": "Um welches Tier handelt es sich", "verletzung_v49_tierort": "Wo wurde die Person durch das Tier verletzt", "verletzung_v49_tiergefahr": "Ist das Tier noch vor Ort und stellt es eine Gefahr für Patient oder Einsatzkräfte dar", "verletzung_v49_stromart": "Um welche Stromart bzw. Stromquelle handelt es sich", "verletzung_v49_stromfrei": "Ist die Stromquelle sicher abgeschaltet und besteht kein weiterer Stromkontakt", "verletzung_v49_stromverbrennung": "Bestehen sichtbare Strommarken oder Verbrennungen", "verletzung_v49_taeter": "Ist der mögliche Täter noch vor Ort", "verletzung_v49_einvernehmlich": "Kann sicher gesagt werden, dass der sexuelle Kontakt nicht einvernehmlich war oder die Person dazu gezwungen wurde", "verletzung_v49_sexverletzung": "Sind Verletzungen zurückgeblieben oder bestehen aktuell Blutungen, starke Schmerzen oder andere akute Beschwerden", "verletzung_v49_vuenergie": "Welche besondere Unfallmechanik liegt vor", "verletzung_v49_vueingeklemmt": "Ist eine Person eingeklemmt oder im Fahrzeug eingeschlossen", "verletzung_v49_exposition": "Welche Art der Verletzung liegt vor", "verletzung_v49_expositionsquelle": "Ist die Gefahrenquelle noch vorhanden oder besteht weitere Expositionsgefahr", "verletzung_v49_stichort": "Wo befindet sich die Stich-/Pfählungsverletzung", "verletzung_v49_sturzhoehe": "Aus welcher Höhe bzw. über wie viele Treppenstufen erfolgte der Sturz", "verletzung_v49_blutung": "Besteht eine starke oder nicht kontrollierbare Blutung", "verletzung_v49_atmung": "Bestehen aktuell Atemprobleme oder eine zunehmende Atemnot", "verletzung_v49_bewusstsein": "Ist die Person wach und ansprechbar", "verletzung_v49_schmerz": "Bestehen starke oder zunehmende Schmerzen", "verletzung_v49_weitere": "Sind weitere Verletzungen, Beschwerden oder auffällige Symptome vorhanden", "verletzung_v49_zugang": "Ist die Person frei zugänglich", "verletzung_v49_zugang_grund": "Warum ist der Patient nicht frei zugänglich", "verletzung_v49_allergie": "Bestehen nach Tierbiss/-stich aktuell Atemprobleme, Schwellungen, Kreislaufprobleme oder eine andere allergische Reaktion", "verletzung_v49_stromsymptome": "Bestehen nach dem Stromunfall Bewusstseinsstörung, Herzbeschwerden, Krampfanfall oder andere auffällige Beschwerden", "verletzung_v49_vublutung": "Gibt es neben der Unfallmechanik sichtbare Verletzungen oder Beschwerden, die besonders beachtet werden müssen", "verletzung_v49_sexakut": "Bestehen aktuell starke Blutungen, Bewusstseinsstörungen, Atemprobleme oder andere akute Beschwerden", "verletzung_v49_expositionsbereich": "Welche Körperregion ist hauptsächlich betroffen", "thl_art": "Welche technische Einsatzlage liegt vor", "lage": "Was ist genau passiert", "vu_anzahl": "Wie viele Fahrzeuge sind beteiligt", "beteiligte": "Sind Personen verletzt oder betroffen", "verletzte_anzahl": "Wie viele verletzte/betroffene Personen gibt es ungefähr", "eingeklemmt": "Sind Personen eingeklemmt oder eingeschlossen", "klemm_anzahl": "Wie viele Personen sind eingeklemmt", "vu_ejektion": "Ist eine Person aus einem Fahrzeug herausgeschleudert worden", "vu_helm": "Hat eine betroffene Zweiradperson den Helm verloren", "vu_fussgaenger": "Wurde ein Fußgänger/Radfahrer/Motorradfahrer angefahren oder überrollt", "vu_abseits": "Ist ein Fahrzeug von der Fahrbahn abgekommen", "vu_windschutz": "Ist dabei die Windschutzscheibe beschädigt worden", "vu_airbag": "Sind Airbags ausgelöst", "vu_dach": "Ist ein Fahrzeug auf dem Dach gelandet", "vu_brand": "Besteht Brand-/Rauchentwicklung", "vu_betriebsstoffe": "Sind Betriebsstoffe ausgetreten", "vu_hv": "Ist eine elektrische Hochvoltanlage betroffen", "vu_verkehr": "Ist die Fahrbahn blockiert oder besteht eine weitere Verkehrsgefahr", "vu_unter": "Ist eine Person unter/zwischen Fahrzeugteilen eingeklemmt", "vu_rettung": "Ist eine technische Rettung über Seitenteil, Dach oder Heck erforderlich", "vu_mehrere": "Sind mehrere Verletzte an unterschiedlichen Fahrzeugen verteilt", "vu_sondergefahr": "Gibt es besondere Gefahren am Unfallort, z. B. Stromleitung, Gefahrgut oder Einsturzgefahr", "wasser_1": "Ist eine Person aktuell im Wasser/unter Wasser oder auf Eis eingebrochen", "wasser_2": "Wurde die Person bereits gerettet", "wasser_3": "Ist die Person wach und ansprechbar", "wasser_4": "Atmet die Person normal", "wasser_5": "Ist die Person unterkühlt oder stark durchnässt", "wasser_6": "Wo befindet sich die Person ungefähr", "wasser_7": "Besteht weitere Gefahr für Helfer", "sturm_1": "Sind Personen gefährdet oder verletzt", "sturm_2": "Sind Straßen blockiert oder Bäume auf Verkehrsflächen gefallen", "sturm_3": "Sind Dächer/Gebäudeteile beschädigt", "sturm_4": "Besteht Gefahr durch Stromleitungen", "sturm_5": "Sind Keller oder Gebäude überflutet", "sturm_6": "Sind weitere Objekte betroffen", "einsturz_1": "Sind Personen eingeschlossen oder verschüttet", "einsturz_2": "Besteht Einsturz-/Nachsturzgefahr", "einsturz_3": "Ist ein Gebäudeteil bereits eingestürzt", "einsturz_4": "Wie viele Personen könnten betroffen sein", "einsturz_5": "Sind Versorgungsleitungen betroffen", "notlage_1": "Warum kann die Person die Situation nicht selbst verlassen", "notlage_2": "Ist die Person wach und ansprechbar", "notlage_3": "Ist die Person verletzt", "notlage_4": "Besteht akute Gefahr durch Höhe, Absturz, Strom, Feuer oder Wasser", "notlage_5": "Ist die Person eingeschlossen/verschlossen", "notlage_6": "Ist ein besonderer Zugang erforderlich", "thl_extra_1": "Besteht Gefahr für weitere Personen", "thl_extra_2": "Besteht Gefahr für Einsatzkräfte", "thl_extra_3": "Sind weitere Rettungsmittel bereits vor Ort", "thl_extra_4": "Ist die Einsatzstelle schwer zugänglich", "thl_extra_5": "Gibt es eine besondere örtliche Gefahrenlage", "thl_extra2_1": "Ist die Unfallstelle auf Autobahn, Bundesstraße oder innerorts", "thl_extra2_2": "Sind Personen aus eigener Kraft aus dem Fahrzeug gelangt", "thl_extra2_3": "Ist ein Fahrzeug stark deformiert", "thl_extra2_4": "Sind Türen/Öffnungen blockiert", "thl_extra2_5": "Besteht Gefahr durch Airbag-/Gurtstraffer-Systeme", "thl_extra2_6": "Ist eine Batterie/Antriebsart unklar oder möglicherweise elektrisch", "thl_extra2_7": "Ist die Einsatzstelle durch Verkehr weiter gefährdet", "thl_extra2_8": "Sind Kinder oder hilfsbedürftige Personen unter den Betroffenen", "thl_extra2_9": "Besteht Gefahr durch Kraftstoffaustritt", "thl_extra2_10": "Sind mehrere Unfallstellen/Trümmerbereiche vorhanden", "thl_extra2_11": "Ist die Person im Wasser sichtbar", "thl_extra2_12": "Ist eine Rettung aus größerer Entfernung erforderlich", "thl_extra2_13": "Besteht Gefahr durch Strömung oder Eisbewegung", "thl_extra2_14": "Sind weitere Personen ins Wasser eingebracht/gefährdet", "thl_extra2_15": "Sind Gebäude oder Dächer akut einsturzgefährdet", "thl_extra2_16": "Sind Personen unter Trümmern vermutet", "thl_extra2_17": "Besteht Gas-/Stromgefahr am beschädigten Gebäude", "thl_extra2_18": "Ist der Zugang für Rettungskräfte sicher möglich", "thl_extra2_19": "Befindet sich die Person in Höhe/Tiefe", "thl_extra2_20": "Ist technisches Spezialgerät erforderlich", "med_anzahl_genau": "Wie viele Personen sind tatsächlich verletzt oder erkrankt", "med_zugang": "Ist die Person frei zugänglich", "med_zugang_grund": "Warum ist die Person nicht frei zugänglich", "fw_common_personen": "Sind Personen betroffen, verletzt oder gefährdet", "fw_common_anzahl": "Wie viele Personen sind ungefähr betroffen", "fw_common_gefahr": "Besteht eine unmittelbare Gefahr für Personen oder Einsatzkräfte", "fw_common_zugang": "Ist die Einsatzstelle für Einsatzkräfte sicher erreichbar", "fw_common_vorort": "Sind bereits andere Einsatzkräfte vor Ort oder informiert", "fw_common_verlauf": "Verändert sich die Lage weiter oder besteht eine Ausbreitungsgefahr", "fw_common_weitere": "Gibt es noch eine weitere wichtige Information für die Einsatzkräfte", "verletzung_v51_muster": "Welche Verletzungsart wird vermutet bzw. soll genauer lokalisiert werden", "verletzung_v51_koerperkarte": "Wo befindet sich die vermutete Verletzung? Bitte direkt am Körperschema markieren.", "aufzug_ort": "Ist der Aufzug über eine eindeutige Objekt-/Gebäudebezeichnung identifizierbar", "aufzug_personen": "Wie viele Personen befinden sich im Aufzug", "aufzug_dauer": "Wie lange besteht die Störung ungefähr", "aufzug_position": "Wo befindet sich die Aufzugskabine", "aufzug_tueren": "Wie ist der Zustand der Aufzugstüren", "aufzug_bewegung": "Besteht eine gefährliche Bewegung oder Quetsch-/Absturzgefahr", "aufzug_gefahr": "Gibt es Rauch, Feuer, Wasser oder eine andere akute Gefahr", "aufzug_zugang": "Kann die Kabine von außen sicher erreicht werden", "aufzug_gefaehrdet": "Sind Personen akut gefährdet oder stark beeinträchtigt", "aufzug_medizin": "Liegt zusätzlich ein medizinischer Notfall vor", "aufzug_med_bewusstsein": "Ist eine betroffene Person bewusstlos oder nicht ansprechbar", "aufzug_med_atmung": "Atmet eine betroffene Person nicht normal oder hat schwere Atemnot", "aufzug_med_blutung": "Besteht eine starke oder nicht stillbare Blutung", "aufzug_med_symptome": "Welche akuten Beschwerden liegen vor", "aufzug_med_krampfstatus": "Dauert der Krampfanfall an oder tritt er wiederholt auf", "gs_lage": "Was ist die Großschadenslage", "gs_orte": "Wo befindet sich die Lage", "gs_betroffene": "Wie viele Personen sind ungefähr betroffen", "gs_gefahren": "Welche besonderen Gefahren sind bekannt? Mehrere Antworten möglich.", "gs_weitere": "Was ist sonst noch wichtig", "gefahrgut_details": "Welche Gefahrstoff-/Gefahrgutangaben sind vor Ort erkennbar"};
const dispatchNeutralLabels = {"med_wem": "Anruferbezug", "med_personen": "Betroffene Personen", "med_anzahl_genau": "Anzahl Betroffene", "med_grund": "Notfallgrund", "med_zugang_grund": "Zugangshindernis", "fw_schadensfall": "Schadensfall", "fw_common_anzahl": "Anzahl Betroffene", "fw_common_vorort": "Weitere Einsatzkräfte", "fw_common_weitere": "Weitere Angaben", "aufzug_ort": "Identifizierbarkeit des Aufzugs", "aufzug_personen": "Personen im Aufzug", "aufzug_dauer": "Störungsdauer", "aufzug_position": "Kabinenposition", "aufzug_tueren": "Aufzugstüren", "aufzug_med_symptome": "Akute Beschwerden", "gs_lage": "Großschadenslage", "gs_orte": "Einsatzort", "gs_betroffene": "Anzahl Betroffene", "gs_gefahren": "Besondere Gefahren", "gs_weitere": "Weitere Angaben", "verletzung_v49_mechanismus": "Unfallmechanismus", "verletzung_v51_muster": "Vermutetes Verletzungsmuster"};
const dispatchLabels = {
  geburt_01:["Schwangerschaft angegeben","Keine Schwangerschaft angegeben","Schwangerschaft unklar"],
  geburt_02:["Wehen eingesetzt","Keine aktuellen Wehen","Wehen unklar"],
  geburt_03:["Regelmäßige Wehen","Wehen nicht regelmäßig","Regelmäßigkeit der Wehen unklar"],
  geburt_04:["Fruchtwasser abgegangen","Kein Fruchtwasserabgang angegeben","Fruchtwasserabgang unklar"],
  geburt_05:["Vaginale Blutung","Keine vaginale Blutung angegeben","Vaginale Blutung unklar"],
  geburt_06:["Starke/zunehmende Schmerzen","Keine starken/zunehmenden Schmerzen angegeben","Schmerzstärke unklar"],
  geburt_07:["Kind sichtbar oder Geburt im Gang laut Angabe","Kind nicht sichtbar und keine laufende Geburt angegeben","Geburtsfortschritt unklar"],
  geburt_08:["Starker Pressdrang","Kein starker Pressdrang angegeben","Pressdrang unklar"],
  geburt_09:["Risikoschwangerschaft bekannt","Keine Risikoschwangerschaft bekannt","Risikoschwangerschaft unklar"],
  geburt_10:["Mehrlingsschwangerschaft bekannt","Keine Mehrlingsschwangerschaft bekannt","Mehrlingsschwangerschaft unklar"],
  geburt_11:["Beckenend- oder Querlage angegeben","Keine Beckenend-/Querlage angegeben","Fruchtlage unklar"],
  geburt_12:["Nabelschnur sichtbar/vorgefallen","Kein sichtbarer Nabelschnurvorfall angegeben","Nabelschnurvorfall unklar"],
  geburt_13:["Ungewöhnliche Veränderung der Fruchtlage","Keine ungewöhnliche Veränderung der Fruchtlage angegeben","Veränderung der Fruchtlage unklar"],
  geburt_14:["Kreislaufprobleme oder Bewusstseinsstörungen","Keine Kreislaufprobleme/Bewusstseinsstörungen angegeben","Kreislauf/Bewusstsein unklar"],
  geburt_15:["Atemprobleme bei der Schwangeren","Keine Atemprobleme angegeben","Atmung unklar"],
  geburt_16:["Starke Kopfschmerzen/Sehstörungen","Keine starken Kopfschmerzen/Sehstörungen angegeben","Kopfschmerzen/Sehstörungen unklar"],
  geburt_17:["Krampfanfälle","Keine Krampfanfälle angegeben","Krampfanfälle unklar"],
  geburt_18:["Kürzliche Geburt erfolgt","Keine kürzliche Geburt angegeben","Kürzliche Geburt unklar"],
  geburt_19:["Starke Blutung nach Geburt","Keine starke Blutung nach Geburt angegeben","Blutung nach Geburt unklar"],
  geburt_20:["Neugeborenes bereits geboren","Neugeborenes noch nicht geboren","Geburtsstatus unklar"],
  med_spricht:["Person kann sprechen","Person kann nicht sprechen","Sprechfähigkeit unklar"],
  med_zugang:["Person frei zugänglich","Person nicht frei zugänglich","Zugang unklar"],
  fw_common_personen:["Personen betroffen, verletzt oder gefährdet","Keine betroffenen/verletzten/gefährdeten Personen angegeben","Betroffene Personen unklar"],
  fw_common_gefahr:["Unmittelbare Gefahr für Personen oder Einsatzkräfte","Keine unmittelbare Gefahr angegeben","Unmittelbare Gefahr unklar"],
  fw_common_zugang:["Einsatzstelle sicher erreichbar","Einsatzstelle nicht sicher erreichbar","Sicherer Zugang unklar"],
  aufzug_gefahr:["Akute Gefahr am Aufzug","Keine akute Gefahr angegeben","Akute Gefahr unklar"],
  aufzug_medizin:["Zusätzlicher medizinischer Notfall","Kein zusätzlicher medizinischer Notfall angegeben","Medizinischer Notfall unklar"]
};
const medicalDispatch54 = {"med_wem":["Geht es um Sie oder um jemand anderen?","Geht es um Sie oder um jemand anderen","quote"],"med_personen":["Wie viele Personen sind betroffen?","Wie viele Personen sind betroffen","quote"],"med_spricht":["Kann der Patient sprechen?","Sprechfähigkeit","label"],"med_demografie":["Wie alt ist der Patient, welches Geburtsdatum und welches Geschlecht liegen vor?","Wie alt ist der Patient, welches Geburtsdatum und welches Geschlecht liegen vor","quote"],"med_grund":["Sagen Sie mir bitte den genauen Grund Ihres Anrufes!","Sagen Sie mir bitte den genauen Grund Ihres Anrufes","quote"],"allergie_01":["Bestehen aktuell Atemprobleme oder eine zunehmende Atemnot?","Aktuell Atemprobleme oder eine zunehmende Atemnot","label"],"allergie_02":["Ist die Person wach und ansprechbar?","Wach und ansprechbar","label"],"allergie_03":["Sind Schwellungen an Lippen, Zunge, Mund oder Hals vorhanden?","Sind Schwellungen an Lippen, Zunge, Mund oder Hals vorhanden","quote"],"allergie_04":["Bestehen Kreislaufprobleme, starke Schwäche oder Kollapsneigung?","Kreislaufprobleme, starke Schwäche oder Kollapsneigung","label"],"allergie_05":["Gab es kurz vor Beginn einen möglichen Auslöser?","Gab es kurz vor Beginn einen möglichen Auslöser","quote"],"allergie_06":["Begannen die Beschwerden plötzlich?","Begannen die Beschwerden plötzlich","quote"],"allergie_07":["Bestehen Hautveränderungen wie Quaddeln, Rötung oder Juckreiz?","Hautveränderungen wie Quaddeln, Rötung oder Juckreiz","label"],"allergie_08":["Bestehen Übelkeit, Erbrechen oder Bauchbeschwerden?","Übelkeit, Erbrechen oder Bauchbeschwerden","label"],"allergie_09":["Hat die Person bereits ein Notfallmedikament angewendet?","Hat die Person bereits ein Notfallmedikament angewendet","quote"],"allergie_10":["Ist die Stimme verändert oder das Schlucken erschwert?","Ist die Stimme verändert oder das Schlucken erschwert","quote"],"allergie_11":["Wird die Atmung beim Sprechen oder Liegen schlechter?","Wird die Atmung beim Sprechen oder Liegen schlechter","quote"],"allergie_12":["Gab es schon einmal eine ähnliche Reaktion?","Gab es schon einmal eine ähnliche Reaktion","quote"],"allergie_13":["Ist eine bekannte Allergie vorhanden?","Ist eine bekannte Allergie vorhanden","quote"],"allergie_14":["War der Auslöser ein Lebensmittel?","War der Auslöser ein Lebensmittel","quote"],"allergie_15":["War der Auslöser ein Medikament?","War der Auslöser ein Medikament","quote"],"allergie_16":["War der Auslöser ein Insektenstich/-biss?","War der Auslöser ein Insektenstich/-biss","quote"],"allergie_17":["War der Auslöser ein Kontaktstoff oder eine Chemikalie?","War der Auslöser ein Kontaktstoff oder eine Chemikalie","quote"],"allergie_18":["Bestehen zusätzlich Brustbeschwerden?","Zusätzlich Brustbeschwerden","label"],"allergie_19":["Besteht Schwindel oder eine deutliche Benommenheit?","Schwindel oder eine deutliche Benommenheit","label"],"allergie_20":["Ist die Haut auffällig blass, grau oder blau?","Ist die Haut auffällig blass, grau oder blau","quote"],"allergie_21":["Bestehen Kribbeln oder Taubheitsgefühle?","Kribbeln oder Taubheitsgefühle","label"],"allergie_22":["Ist die Person allein?","Ist die Person allein","quote"],"allergie_23":["Kann der Auslöser weiterhin einwirken?","Kann der Auslöser weiterhin einwirken","quote"],"allergie_24":["Wird die Reaktion trotz Maßnahmen stärker?","Wird die Reaktion trotz Maßnahmen stärker","quote"],"allergie_25":["Gibt es weitere betroffene Personen mit ähnlichen Beschwerden?","Gibt es weitere betroffene Personen mit ähnlichen Beschwerden","quote"],"allergie_26":["Was ist über den Verlauf seit Beginn bekannt?","Was ist über den Verlauf seit Beginn bekannt","quote"],"atem_01":["Besteht aktuell Atemnot oder eine deutlich erschwerte Atmung?","Aktuell Atemnot oder eine deutlich erschwerte Atmung","label"],"atem_02":["Ist die Person wach und ansprechbar?","Wach und ansprechbar","label"],"atem_03":["Kann die Person ganze Sätze sprechen?","Kann die Person ganze Sätze sprechen","quote"],"atem_04":["Ist die Atmung sehr schnell, sehr langsam oder auffällig?","Ist die Atmung sehr schnell, sehr langsam oder auffällig","quote"],"atem_05":["Sind Lippen/Gesicht blau oder grau verfärbt?","Sind Lippen/Gesicht blau oder grau verfärbt","quote"],"atem_06":["Bestehen pfeifende Atemgeräusche?","Pfeifende Atemgeräusche","label"],"atem_07":["Bestehen ungewöhnliche Geräusche bei der Einatmung?","Ungewöhnliche Geräusche bei der Einatmung","label"],"atem_08":["Besteht der Verdacht auf Fremdkörper/Aspiration?","Der Verdacht auf Fremdkörper/Aspiration","label"],"atem_09":["Ist die Atemnot plötzlich aufgetreten?","Ist die Atemnot plötzlich aufgetreten","quote"],"atem_10":["Besteht eine bekannte Asthma- oder COPD-Erkrankung?","Eine bekannte Asthma- oder COPD-Erkrankung","label"],"atem_11":["Besteht eine bekannte Herz- oder Lungenerkrankung?","Eine bekannte Herz- oder Lungenerkrankung","label"],"atem_12":["Gab es einen Unfall oder eine Verletzung im Zusammenhang mit der Atemnot?","Gab es einen Unfall oder eine Verletzung im Zusammenhang mit der Atemnot","quote"],"atem_13":["Bestehen Brustschmerzen gleichzeitig?","Brustschmerzen gleichzeitig","label"],"atem_14":["Bestehen Husten oder auffälliger Auswurf?","Husten oder auffälliger Auswurf","label"],"atem_15":["Besteht Fieber oder ein Infektverdacht?","Fieber oder ein Infektverdacht","label"],"atem_16":["Wird die Atmung im Liegen schlechter?","Wird die Atmung im Liegen schlechter","quote"],"atem_17":["Besteht eine bekannte Allergie oder mögliche allergische Reaktion?","Eine bekannte Allergie oder mögliche allergische Reaktion","label"],"atem_18":["Hat die Person ein Inhalations-/Notfallmedikament angewendet?","Hat die Person ein Inhalations-/Notfallmedikament angewendet","quote"],"atem_19":["Hat sich die Atemnot trotz Maßnahmen verschlechtert?","Hat sich die Atemnot trotz Maßnahmen verschlechtert","quote"],"atem_20":["Bestehen Schwellungen im Mund-/Rachenbereich?","Schwellungen im Mund-/Rachenbereich","label"],"atem_21":["Ist die Person sehr erschöpft oder kann kaum noch sprechen?","Ist die Person sehr erschöpft oder kann kaum noch sprechen","quote"],"atem_22":["Gab es Rauch-/Gas-/Chemikalienkontakt?","Gab es Rauch-/Gas-/Chemikalienkontakt","quote"],"atem_23":["Ist die Atemnot nach einem Verschlucken begonnen?","Ist die Atemnot nach einem Verschlucken begonnen","quote"],"atem_24":["Besteht eine Schwangerschaft oder kürzliche Geburt?","Eine Schwangerschaft oder kürzliche Geburt","label"],"atem_25":["Ist eine Beatmung oder ein Atemhilfsmittel vorhanden?","Ist eine Beatmung oder ein Atemhilfsmittel vorhanden","quote"],"atem_26":["Wie hat sich die Atemnot seit Beginn entwickelt?","Wie hat sich die Atemnot seit Beginn entwickelt","quote"],"bauch_01":["Sind die Bauchschmerzen aktuell stark oder sehr stark?","Sind die Bauchschmerzen aktuell stark oder sehr stark","quote"],"bauch_02":["Begannen die Bauchschmerzen plötzlich?","Begannen die Bauchschmerzen plötzlich","quote"],"bauch_03":["Besteht ein harter oder deutlich gespannter Bauch?","Ein harter oder deutlich gespannter Bauch","label"],"bauch_04":["Bestehen Übelkeit oder Erbrechen?","Übelkeit oder Erbrechen","label"],"bauch_05":["Ist Blut im Erbrochenen sichtbar?","Ist Blut im Erbrochenen sichtbar","quote"],"bauch_06":["Ist Blut oder schwarzer Stuhl aufgefallen?","Ist Blut oder schwarzer Stuhl aufgefallen","quote"],"bauch_07":["Besteht Fieber oder Schüttelfrost?","Fieber oder Schüttelfrost","label"],"bauch_08":["Besteht eine deutliche Kreislaufverschlechterung?","Eine deutliche Kreislaufverschlechterung","label"],"bauch_09":["Kann die Person normal trinken?","Kann die Person normal trinken","quote"],"bauch_10":["Kann Stuhl abgesetzt werden?","Kann Stuhl abgesetzt werden","quote"],"bauch_11":["Können Winde abgehen?","Können Winde abgehen","quote"],"bauch_12":["Ist der Bauch deutlich gebläht?","Ist der Bauch deutlich gebläht","quote"],"bauch_13":["Gab es eine Bauchoperation in der Vorgeschichte?","Gab es eine Bauchoperation in der Vorgeschichte","quote"],"bauch_14":["Besteht ein bekannter Leisten-/Narbenbruch?","Ein bekannter Leisten-/Narbenbruch","label"],"bauch_15":["Besteht eine bekannte chronische Darmerkrankung?","Eine bekannte chronische Darmerkrankung","label"],"bauch_16":["Besteht eine Schwangerschaftsmöglichkeit?","Eine Schwangerschaftsmöglichkeit","label"],"bauch_17":["Sind die Beschwerden nach einer ungewöhnlich großen Mahlzeit aufgetreten?","Sind die Beschwerden nach einer ungewöhnlich großen Mahlzeit aufgetreten","quote"],"bauch_18":["Wurde eine sehr große Menge Obst wie Orangen/Mandarinen gegessen und besteht danach starke Verstopfung?","Wurde eine sehr große Menge Obst wie Orangen/Mandarinen gegessen und besteht danach starke Verstopfung","quote"],"bauch_19":["Besteht der Verdacht auf Darmverschluss (Ileus) anhand von Schmerzen, Aufblähung, Erbrechen und fehlendem Stuhl/Wind?","Der Verdacht auf Darmverschluss (Ileus) anhand von Schmerzen, Aufblähung, Erbrechen und fehlendem Stuhl/Wind","label"],"bauch_20":["Sind die Schmerzen kolikartig/wellenförmig?","Sind die Schmerzen kolikartig/wellenförmig","quote"],"bauch_21":["Strahlen die Schmerzen in Rücken oder Schulter aus?","Strahlen die Schmerzen in Rücken oder Schulter aus","quote"],"bauch_22":["Bestehen Probleme beim Wasserlassen?","Probleme beim Wasserlassen","label"],"bauch_23":["Bestehen gynäkologische Beschwerden oder vaginale Blutungen?","Gynäkologische Beschwerden oder vaginale Blutungen","label"],"bauch_24":["Ist der Schmerz bei Bewegung oder Erschütterung deutlich stärker?","Ist der Schmerz bei Bewegung oder Erschütterung deutlich stärker","quote"],"bauch_25":["Gab es einen Bauchunfall oder Schlag auf den Bauch?","Gab es einen Bauchunfall oder Schlag auf den Bauch","quote"],"bauch_26":["Wie hat sich der Schmerz seit Beginn entwickelt?","Wie hat sich der Schmerz seit Beginn entwickelt","quote"],"bewusstsein_01":["Ist die Person aktuell ansprechbar?","Ist die Person aktuell ansprechbar","quote"],"bewusstsein_02":["Reagiert die Person auf Ansprache?","Reagiert die Person auf Ansprache","quote"],"bewusstsein_03":["Reagiert die Person auf Berührung?","Reagiert die Person auf Berührung","quote"],"bewusstsein_04":["Ist eine plötzliche Wesensveränderung aufgefallen?","Ist eine plötzliche Wesensveränderung aufgefallen","quote"],"bewusstsein_05":["Ist die Person zeitlich/örtlich nicht orientiert?","Ist die Person zeitlich/örtlich nicht orientiert","quote"],"bewusstsein_06":["Bestehen Sprach- oder Verständigungsprobleme?","Sprach- oder Verständigungsprobleme","label"],"bewusstsein_07":["Bestehen neue Lähmungen oder Gefühlsstörungen?","Neue Lähmungen oder Gefühlsstörungen","label"],"bewusstsein_08":["Bestehen neue Sehstörungen?","Neue Sehstörungen","label"],"bewusstsein_09":["Besteht eine ungewöhnliche Schläfrigkeit?","Eine ungewöhnliche Schläfrigkeit","label"],"bewusstsein_10":["Gab es einen Sturz oder Kopfstoß?","Gab es einen Sturz oder Kopfstoß","quote"],"bewusstsein_11":["Bestehen Krämpfe oder Zuckungen?","Krämpfe oder Zuckungen","label"],"bewusstsein_12":["Bestehen Atemprobleme?","Atemprobleme","label"],"bewusstsein_13":["Bestehen Brustschmerzen?","Brustschmerzen","label"],"bewusstsein_14":["Bestehen starke Kopfschmerzen?","Starke Kopfschmerzen","label"],"bewusstsein_15":["Besteht Fieber?","Fieber","label"],"bewusstsein_16":["Besteht der Verdacht auf Alkohol-/Drogen-/Medikamenteneinfluss?","Der Verdacht auf Alkohol-/Drogen-/Medikamenteneinfluss","label"],"bewusstsein_17":["Besteht der Verdacht auf Vergiftung?","Der Verdacht auf Vergiftung","label"],"bewusstsein_18":["Ist Diabetes bekannt?","Ist Diabetes bekannt","quote"],"bewusstsein_19":["Wurde ein auffälliger Blutzucker gemessen?","Wurde ein auffälliger Blutzucker gemessen","quote"],"bewusstsein_20":["Gab es eine kürzliche Infektion oder Erkrankung?","Gab es eine kürzliche Infektion oder Erkrankung","quote"],"bewusstsein_21":["Besteht Nackensteifigkeit?","Nackensteifigkeit","label"],"bewusstsein_22":["Gab es eine neue schwere psychische Belastung?","Gab es eine neue schwere psychische Belastung","quote"],"bewusstsein_23":["Besteht eine Eigen- oder Fremdgefährdung?","Eine Eigen- oder Fremdgefährdung","label"],"bewusstsein_24":["Ist die Veränderung plötzlich aufgetreten?","Ist die Veränderung plötzlich aufgetreten","quote"],"bewusstsein_25":["Ist die Person seit dem Ereignis wieder vollständig normal?","Ist die Person seit dem Ereignis wieder vollständig normal","quote"],"bewusstsein_26":["Wie entwickelt sich die Bewusstseinsstörung?","Wie entwickelt sich die Bewusstseinsstörung","quote"],"blutung_01":["Ist die Person durch ein Ereignis/Trauma verletzt worden?","Ist die Person durch ein Ereignis/Trauma verletzt worden","quote"],"blutung_02":["Wo befindet sich die Blutung?","Wo befindet sich die Blutung","quote"],"blutung_03":["Ist die Blutung aktuell stark oder nicht kontrollierbar?","Ist die Blutung aktuell stark oder nicht kontrollierbar","quote"],"blutung_04":["Bestehen Kreislaufprobleme, Schwäche oder Kollapsneigung?","Kreislaufprobleme, Schwäche oder Kollapsneigung","label"],"blutung_05":["Ist die Person blass, kalt-schweißig oder ungewöhnlich schläfrig?","Ist die Person blass, kalt-schweißig oder ungewöhnlich schläfrig","quote"],"blutung_06":["Besteht Schwindel oder Beinahe-Bewusstlosigkeit?","Schwindel oder Beinahe-Bewusstlosigkeit","label"],"blutung_07":["Nimmt die Person Blutverdünner/Antikoagulanzien?","Nimmt die Person Blutverdünner/Antikoagulanzien","quote"],"blutung_08":["Ist eine Gerinnungsstörung bekannt?","Ist eine Gerinnungsstörung bekannt","quote"],"blutung_09":["Hat die Blutung plötzlich begonnen?","Hat die Blutung plötzlich begonnen","quote"],"blutung_10":["Ist die Blutungsquelle sichtbar und erreichbar?","Ist die Blutungsquelle sichtbar und erreichbar","quote"],"blutung_11":["Konnte die Blutung bisher gestoppt werden?","Konnte die Blutung bisher gestoppt werden","quote"],"blutung_12":["Hat die Blutungsmenge zugenommen?","Hat die Blutungsmenge zugenommen","quote"],"blutung_13":["Bestehen zusätzlich starke Schmerzen?","Zusätzlich starke Schmerzen","label"],"blutung_14":["Bestehen Atemprobleme?","Atemprobleme","label"],"blutung_15":["Ist Blut in Erbrochenem oder Speichel?","Ist Blut in Erbrochenem oder Speichel","quote"],"blutung_16":["Ist der Stuhl schwarz/teerartig oder blutig?","Ist der Stuhl schwarz/teerartig oder blutig","quote"],"blutung_17":["Bestehen starke Bauchschmerzen?","Starke Bauchschmerzen","label"],"blutung_18":["Besteht eine Schwangerschaft oder kürzliche Geburt?","Eine Schwangerschaft oder kürzliche Geburt","label"],"blutung_19":["Bestehen starke vaginale Blutungen?","Starke vaginale Blutungen","label"],"blutung_20":["Besteht eine Harnblutung?","Eine Harnblutung","label"],"blutung_21":["Besteht eine starke Nasen-/Rachenblutung?","Eine starke Nasen-/Rachenblutung","label"],"blutung_22":["Besteht eine Blutung aus einer Varize/Beinvarize?","Eine Blutung aus einer Varize/Beinvarize","label"],"blutung_23":["Besteht eine Blutung aus Shunt, Katheter oder Zugang?","Eine Blutung aus Shunt, Katheter oder Zugang","label"],"blutung_24":["Ist eine Druckmaßnahme bereits durchgeführt worden?","Ist eine Druckmaßnahme bereits durchgeführt worden","quote"],"blutung_25":["Ist die Person während der Blutung kollabiert oder bewusstlos geworden?","Ist die Person während der Blutung kollabiert oder bewusstlos geworden","quote"],"blutung_26":["Wie entwickelt sich die Blutung?","Wie entwickelt sich die Blutung","quote"],"brust_01":["Bestehen aktuell Brustschmerzen oder Druckgefühl?","Aktuell Brustschmerzen oder Druckgefühl","label"],"brust_02":["Begannen die Beschwerden plötzlich?","Begannen die Beschwerden plötzlich","quote"],"brust_03":["Strahlen die Beschwerden in Arm, Schulter, Rücken, Hals oder Kiefer aus?","Strahlen die Beschwerden in Arm, Schulter, Rücken, Hals oder Kiefer aus","quote"],"brust_04":["Bestehen gleichzeitig Atemnot, kalter Schweiß oder Übelkeit?","Gleichzeitig Atemnot, kalter Schweiß oder Übelkeit","label"],"brust_05":["Ist die Person blass oder kreislaufinstabil?","Ist die Person blass oder kreislaufinstabil","quote"],"brust_06":["Bestehen Herzrhythmusstörungen oder Herzrasen?","Herzrhythmusstörungen oder Herzrasen","label"],"brust_07":["Ist eine koronare Herzerkrankung bekannt?","Ist eine koronare Herzerkrankung bekannt","quote"],"brust_08":["Ist eine Herzinsuffizienz bekannt?","Ist eine Herzinsuffizienz bekannt","quote"],"brust_09":["Besteht Bluthochdruck?","Bluthochdruck","label"],"brust_10":["Ist Diabetes bekannt?","Ist Diabetes bekannt","quote"],"brust_11":["Raucht die Person oder hat sie früher stark geraucht?","Raucht die Person oder hat sie früher stark geraucht","quote"],"brust_12":["Gab es eine körperliche Belastung vor Beginn?","Gab es eine körperliche Belastung vor Beginn","quote"],"brust_13":["Besteht ein Zusammenhang mit Atmung oder Husten?","Ein Zusammenhang mit Atmung oder Husten","label"],"brust_14":["Gab es einen Brustkorb-Unfall?","Gab es einen Brustkorb-Unfall","quote"],"brust_15":["Ist der Schmerz stechend, reißend oder ungewöhnlich?","Ist der Schmerz stechend, reißend oder ungewöhnlich","quote"],"brust_16":["Besteht eine Ohnmacht oder Beinahe-Ohnmacht?","Eine Ohnmacht oder Beinahe-Ohnmacht","label"],"brust_17":["Besteht neurologische Auffälligkeit gleichzeitig?","Neurologische Auffälligkeit gleichzeitig","label"],"brust_18":["Besteht Fieber oder Infektzeichen?","Fieber oder Infektzeichen","label"],"brust_19":["Wurde bereits ein Notfallmedikament genommen?","Wurde bereits ein Notfallmedikament genommen","quote"],"brust_20":["Hat sich der Schmerz seit Beginn verändert?","Hat sich der Schmerz seit Beginn verändert","quote"],"brust_21":["Besteht aktuell eine starke Verschlechterung?","Aktuell eine starke Verschlechterung","label"],"brust_22":["Besteht eine bekannte Gefäßerkrankung?","Eine bekannte Gefäßerkrankung","label"],"brust_23":["Besteht eine Schwangerschaft oder kürzliche Geburt?","Eine Schwangerschaft oder kürzliche Geburt","label"],"brust_24":["Bestehen Schluckbeschwerden oder Schmerzen hinter dem Brustbein?","Schluckbeschwerden oder Schmerzen hinter dem Brustbein","label"],"brust_25":["Bestehen Rücken-/Oberbauchschmerzen gleichzeitig?","Rücken-/Oberbauchschmerzen gleichzeitig","label"],"brust_26":["Wie ist der aktuelle Verlauf?","Wie ist der aktuelle Verlauf","quote"],"erkrankung_01":["Ist die Person aktuell deutlich beeinträchtigt oder krank wirkend?","Ist die Person aktuell deutlich beeinträchtigt oder krank wirkend","quote"],"erkrankung_02":["Ist die Person wach und ansprechbar?","Wach und ansprechbar","label"],"erkrankung_03":["Bestehen Atemprobleme?","Atemprobleme","label"],"erkrankung_04":["Bestehen Brustschmerzen?","Brustschmerzen","label"],"erkrankung_05":["Bestehen Bauchschmerzen?","Bauchschmerzen","label"],"erkrankung_06":["Bestehen starke Schmerzen?","Starke Schmerzen","label"],"erkrankung_07":["Bestehen Fieber oder Schüttelfrost?","Fieber oder Schüttelfrost","label"],"erkrankung_08":["Bestehen Erbrechen oder Durchfall?","Erbrechen oder Durchfall","label"],"erkrankung_09":["Besteht eine deutliche Kreislaufverschlechterung?","Eine deutliche Kreislaufverschlechterung","label"],"erkrankung_10":["Besteht eine neue neurologische Auffälligkeit?","Eine neue neurologische Auffälligkeit","label"],"erkrankung_11":["Besteht eine bekannte relevante Vorerkrankung?","Eine bekannte relevante Vorerkrankung","label"],"erkrankung_12":["Wurden Medikamente neu begonnen oder verändert?","Wurden Medikamente neu begonnen oder verändert","quote"],"erkrankung_13":["Wurde ein auffälliger Blutdruck gemessen?","Wurde ein auffälliger Blutdruck gemessen","quote"],"erkrankung_14":["Wurde ein auffälliger Blutzucker gemessen?","Wurde ein auffälliger Blutzucker gemessen","quote"],"erkrankung_15":["Bestehen Probleme beim Wasserlassen?","Probleme beim Wasserlassen","label"],"erkrankung_16":["Bestehen Probleme beim Gehen oder Stehen?","Probleme beim Gehen oder Stehen","label"],"erkrankung_17":["Besteht eine mögliche Infektion?","Eine mögliche Infektion","label"],"erkrankung_18":["Besteht eine mögliche Vergiftung/Überdosierung?","Eine mögliche Vergiftung/Überdosierung","label"],"erkrankung_19":["Gab es einen Sturz oder Unfall?","Gab es einen Sturz oder Unfall","quote"],"erkrankung_20":["Besteht eine allergische Reaktion?","Eine allergische Reaktion","label"],"erkrankung_21":["Besteht eine Schwangerschaft oder kürzliche Geburt?","Eine Schwangerschaft oder kürzliche Geburt","label"],"erkrankung_22":["Besteht eine deutliche Verschlechterung während des Telefonats?","Eine deutliche Verschlechterung während des Telefonats","label"],"erkrankung_23":["Sind mehrere Personen ähnlich erkrankt?","Sind mehrere Personen ähnlich erkrankt","quote"],"erkrankung_24":["Ist der Beginn plötzlich gewesen?","Ist der Beginn plötzlich gewesen","quote"],"erkrankung_25":["Ist die Ursache weiterhin unklar?","Ist die Ursache weiterhin unklar","quote"],"erkrankung_26":["Wie entwickelt sich der Zustand?","Wie entwickelt sich der Zustand","quote"],"geburt_01":["Besteht eine Schwangerschaft?","Eine Schwangerschaft","label"],"geburt_02":["Bestehen aktuell Wehen?","Aktuell Wehen","label"],"geburt_03":["Sind die Wehen regelmäßig?","Regelmäßige Wehen","label"],"geburt_04":["Ist Fruchtwasser abgegangen?","Fruchtwasserabgang","label"],"geburt_05":["Besteht eine vaginale Blutung?","Eine vaginale Blutung","label"],"geburt_06":["Bestehen starke oder zunehmende Schmerzen?","Starke oder zunehmende Schmerzen","label"],"geburt_07":["Ist das Kind bereits sichtbar oder kommt es zur Geburt?","Kind sichtbar oder Geburt im Gang","label"],"geburt_08":["Besteht ein starker Pressdrang?","Ein starker Pressdrang","label"],"geburt_09":["Ist die Schwangerschaft bekannt als Risikoschwangerschaft?","Ist die Schwangerschaft bekannt als Risikoschwangerschaft","quote"],"geburt_10":["Ist eine Mehrlingsschwangerschaft bekannt?","Ist eine Mehrlingsschwangerschaft bekannt","quote"],"geburt_11":["Besteht eine Beckenendlage oder Querlage nach bisheriger Information?","Eine Beckenendlage oder Querlage nach bisheriger Information","label"],"geburt_12":["Ist die Nabelschnur sichtbar/vorgefallen?","Ist die Nabelschnur sichtbar/vorgefallen","quote"],"geburt_13":["Hat sich die Fruchtlage ungewöhnlich verändert?","Hat sich die Fruchtlage ungewöhnlich verändert","quote"],"geburt_14":["Bestehen Kreislaufprobleme oder Bewusstseinsstörungen?","Kreislaufprobleme oder Bewusstseinsstörungen","label"],"geburt_15":["Bestehen Atemprobleme bei der Schwangeren?","Atemprobleme bei der Schwangeren","label"],"geburt_16":["Bestehen starke Kopfschmerzen/Sehstörungen?","Starke Kopfschmerzen/Sehstörungen","label"],"geburt_17":["Bestehen Krampfanfälle?","Krampfanfälle","label"],"geburt_18":["Ist eine kürzliche Geburt erfolgt?","Ist eine kürzliche Geburt erfolgt","quote"],"geburt_19":["Besteht eine starke Blutung nach Geburt?","Eine starke Blutung nach Geburt","label"],"geburt_20":["Ist das Neugeborene bereits geboren?","Ist das Neugeborene bereits geboren","quote"],"geburt_21":["Atmet das Neugeborene normal?","Normale Atmung des Neugeborenen","label"],"geburt_22":["Reagiert das Neugeborene?","Reaktion des Neugeborenen","label"],"geburt_23":["Besteht eine bekannte Plazenta-/Geburtskomplikation?","Eine bekannte Plazenta-/Geburtskomplikation","label"],"geburt_24":["Ist die Entfernung zur nächsten geeigneten Klinik bekannt?","Ist die Entfernung zur nächsten geeigneten Klinik bekannt","quote"],"geburt_25":["Ist eine Hebamme/ärztliche Betreuung vor Ort?","Ist eine Hebamme/ärztliche Betreuung vor Ort","quote"],"geburt_26":["Wie entwickelt sich die Situation?","Wie entwickelt sich die Situation","quote"],"neuro_01":["Bestehen neue Lähmungen oder Kraftverluste?","Neue Lähmungen oder Kraftverluste","label"],"neuro_02":["Hängt ein Mundwinkel herab?","Hängt ein Mundwinkel herab","quote"],"neuro_03":["Kann die Person beide Arme gleich gut heben?","Kann die Person beide Arme gleich gut heben","quote"],"neuro_04":["Kann die Person verständlich sprechen?","Kann die Person verständlich sprechen","quote"],"neuro_05":["Bestehen neue Sehstörungen oder Doppelbilder?","Neue Sehstörungen oder Doppelbilder","label"],"neuro_06":["Besteht eine neue deutliche Gang-/Gleichgewichtsstörung?","Eine neue deutliche Gang-/Gleichgewichtsstörung","label"],"neuro_07":["Bestehen neue Taubheitsgefühle?","Neue Taubheitsgefühle","label"],"neuro_08":["Begannen die Beschwerden plötzlich?","Begannen die Beschwerden plötzlich","quote"],"neuro_09":["Ist der Beginnzeitpunkt bekannt?","Ist der Beginnzeitpunkt bekannt","quote"],"neuro_10":["Bestehen starke Kopfschmerzen gleichzeitig?","Starke Kopfschmerzen gleichzeitig","label"],"neuro_11":["Bestehen Bewusstseinsstörungen?","Bewusstseinsstörungen","label"],"neuro_12":["Bestehen Krampfanfälle?","Krampfanfälle","label"],"neuro_13":["Besteht Nackensteifigkeit?","Nackensteifigkeit","label"],"neuro_14":["Besteht Fieber?","Fieber","label"],"neuro_15":["Gab es einen Sturz/Kopfstoß?","Gab es einen Sturz/Kopfstoß","quote"],"neuro_16":["Nimmt die Person Blutverdünner?","Einnahme von Blutverdünnern","label"],"neuro_17":["Ist ein früherer Schlaganfall/TIA bekannt?","Ist ein früherer Schlaganfall/TIA bekannt","quote"],"neuro_18":["Besteht eine bekannte Epilepsie?","Eine bekannte Epilepsie","label"],"neuro_19":["Besteht eine bekannte Migräne?","Eine bekannte Migräne","label"],"neuro_20":["Sind die Symptome seit Beginn besser geworden?","Sind die Symptome seit Beginn besser geworden","quote"],"neuro_21":["Sind die Symptome seit Beginn schlechter geworden?","Sind die Symptome seit Beginn schlechter geworden","quote"],"neuro_22":["Sind mehrere neurologische Symptome gleichzeitig vorhanden?","Sind mehrere neurologische Symptome gleichzeitig vorhanden","quote"],"neuro_23":["Ist die Person aktuell allein?","Ist die Person aktuell allein","quote"],"neuro_24":["Besteht eine mögliche Vergiftung?","Eine mögliche Vergiftung","label"],"neuro_25":["Besteht eine Schwangerschaft oder kürzliche Geburt?","Eine Schwangerschaft oder kürzliche Geburt","label"],"neuro_26":["Wie ist der Verlauf seit Beginn?","Wie ist der Verlauf seit Beginn","quote"],"herzrhythmus_01":["Besteht aktuell Herzrasen oder ein auffällig langsamer Puls?","Aktuell Herzrasen oder ein auffällig langsamer Puls","label"],"herzrhythmus_02":["Bestehen Brustschmerzen?","Brustschmerzen","label"],"herzrhythmus_03":["Bestehen Atemnot oder Luftnot?","Atemnot oder Luftnot","label"],"herzrhythmus_04":["Ist die Person bewusstseinsgestört oder kollabiert?","Ist die Person bewusstseinsgestört oder kollabiert","quote"],"herzrhythmus_05":["Bestehen Schwindel oder Beinahe-Ohnmacht?","Schwindel oder Beinahe-Ohnmacht","label"],"herzrhythmus_06":["Begann das Herzrasen plötzlich?","Begann das Herzrasen plötzlich","quote"],"herzrhythmus_07":["Ist eine Herzrhythmusstörung bekannt?","Ist eine Herzrhythmusstörung bekannt","quote"],"herzrhythmus_08":["Ist eine Herzerkrankung bekannt?","Ist eine Herzerkrankung bekannt","quote"],"herzrhythmus_09":["Ist ein Herzschrittmacher/ICD vorhanden?","Ist ein Herzschrittmacher/ICD vorhanden","quote"],"herzrhythmus_10":["Nimmt die Person Herz-/Blutdruckmedikamente?","Nimmt die Person Herz-/Blutdruckmedikamente","quote"],"herzrhythmus_11":["Wurde ein Pulswert gemessen?","Wurde ein Pulswert gemessen","quote"],"herzrhythmus_12":["Wurde ein Blutdruckwert gemessen?","Wurde ein Blutdruckwert gemessen","quote"],"herzrhythmus_13":["Besteht eine deutliche Schwäche?","Eine deutliche Schwäche","label"],"herzrhythmus_14":["Besteht kalter Schweiß oder Blässe?","Kalter Schweiß oder Blässe","label"],"herzrhythmus_15":["Bestehen neurologische Auffälligkeiten?","Neurologische Auffälligkeiten","label"],"herzrhythmus_16":["Gab es körperliche Belastung vor Beginn?","Gab es körperliche Belastung vor Beginn","quote"],"herzrhythmus_17":["Besteht Fieber oder Infekt?","Fieber oder Infekt","label"],"herzrhythmus_18":["Besteht eine mögliche Vergiftung/Überdosierung?","Eine mögliche Vergiftung/Überdosierung","label"],"herzrhythmus_19":["Hat die Person das Ereignis bereits öfter erlebt?","Hat die Person das Ereignis bereits öfter erlebt","quote"],"herzrhythmus_20":["Ist die Herzfrequenz weiterhin auffällig?","Ist die Herzfrequenz weiterhin auffällig","quote"],"herzrhythmus_21":["Besteht eine Schwangerschaft oder kürzliche Geburt?","Eine Schwangerschaft oder kürzliche Geburt","label"],"herzrhythmus_22":["Besteht eine bekannte Elektrolytstörung?","Eine bekannte Elektrolytstörung","label"],"herzrhythmus_23":["Wurde ein Gerät/Implantat alarmiert?","Wurde ein Gerät/Implantat alarmiert","quote"],"herzrhythmus_24":["Ist der Rhythmus unregelmäßig wahrnehmbar?","Ist der Rhythmus unregelmäßig wahrnehmbar","quote"],"herzrhythmus_25":["Ist der Zustand aktuell stabil?","Ist der Zustand aktuell stabil","quote"],"herzrhythmus_26":["Wie entwickelt sich das Ereignis?","Wie entwickelt sich das Ereignis","quote"],"hitze_01":["Besteht eine deutlich erhöhte Körpertemperatur oder Überwärmung?","Eine deutlich erhöhte Körpertemperatur oder Überwärmung","label"],"hitze_02":["Besteht Bewusstseinsstörung?","Bewusstseinsstörung","label"],"hitze_03":["Bestehen Krampfanfälle?","Krampfanfälle","label"],"hitze_04":["Bestehen starke Kopfschmerzen?","Starke Kopfschmerzen","label"],"hitze_05":["Ist die Haut ungewöhnlich heiß?","Ist die Haut ungewöhnlich heiß","quote"],"hitze_06":["Besteht starke Schwäche oder Kollapsneigung?","Starke Schwäche oder Kollapsneigung","label"],"hitze_07":["Besteht starke Verwirrtheit?","Starke Verwirrtheit","label"],"hitze_08":["War die Person längere Zeit Hitze ausgesetzt?","War die Person längere Zeit Hitze ausgesetzt","quote"],"hitze_09":["War die Person körperlich stark belastet?","War die Person körperlich stark belastet","quote"],"hitze_10":["Besteht eine relevante Vorerkrankung?","Eine relevante Vorerkrankung","label"],"hitze_11":["Wurden ausreichend Getränke aufgenommen?","Wurden ausreichend Getränke aufgenommen","quote"],"hitze_12":["Bestehen Erbrechen oder Durchfall?","Erbrechen oder Durchfall","label"],"hitze_13":["Bestehen Muskelkrämpfe?","Muskelkrämpfe","label"],"hitze_14":["Bestehen Schüttelfrost oder Unterkühlung?","Schüttelfrost oder Unterkühlung","label"],"hitze_15":["War die Person Kälte/Nässe ausgesetzt?","War die Person Kälte/Nässe ausgesetzt","quote"],"hitze_16":["Ist die Haut auffällig blass oder blau?","Ist die Haut auffällig blass oder blau","quote"],"hitze_17":["Bestehen Atemprobleme?","Atemprobleme","label"],"hitze_18":["Bestehen Brustschmerzen?","Brustschmerzen","label"],"hitze_19":["Besteht eine mögliche Vergiftung?","Eine mögliche Vergiftung","label"],"hitze_20":["Ist eine starke Temperaturabweichung gemessen worden?","Ist eine starke Temperaturabweichung gemessen worden","quote"],"hitze_21":["Besteht bei einem Kind eine relevante Überwärmung/Unterkühlung?","Bei einem Kind eine relevante Überwärmung/Unterkühlung","label"],"hitze_22":["War die Person im Fahrzeug/geschlossenen Raum?","War die Person im Fahrzeug/geschlossenen Raum","quote"],"hitze_23":["Besteht eine Schwangerschaft?","Eine Schwangerschaft","label"],"hitze_24":["Besteht eine deutliche Verschlechterung?","Eine deutliche Verschlechterung","label"],"hitze_25":["Ist die Ursache weiterhin vorhanden?","Ist die Ursache weiterhin vorhanden","quote"],"hitze_26":["Wie ist der Verlauf?","Wie ist der Verlauf","quote"],"kollaps_01":["Ist die Person aktuell bewusstlos oder nicht ansprechbar?","Ist die Person aktuell bewusstlos oder nicht ansprechbar","quote"],"kollaps_02":["Atmet die Person normal?","Atmet die Person normal","quote"],"kollaps_03":["Gab es eine Ohnmacht/Kollaps?","Gab es eine Ohnmacht/Kollaps","quote"],"kollaps_04":["Bestehen Brustschmerzen?","Brustschmerzen","label"],"kollaps_05":["Bestehen Atemnot?","Atemnot","label"],"kollaps_06":["Bestehen Herzrhythmusstörungen?","Herzrhythmusstörungen","label"],"kollaps_07":["Gab es einen Sturz beim Kollaps?","Gab es einen Sturz beim Kollaps","quote"],"kollaps_08":["Bestehen Verletzungen nach dem Sturz?","Verletzungen nach dem Sturz","label"],"kollaps_09":["Bestehen neurologische Auffälligkeiten?","Neurologische Auffälligkeiten","label"],"kollaps_10":["Bestehen Krampfanfälle oder Zuckungen?","Krampfanfälle oder Zuckungen","label"],"kollaps_11":["Ist Diabetes bekannt?","Ist Diabetes bekannt","quote"],"kollaps_12":["Wurde ein Blutzucker gemessen?","Wurde ein Blutzucker gemessen","quote"],"kollaps_13":["Bestehen Blutungen?","Blutungen","label"],"kollaps_14":["Besteht Fieber/Infekt?","Fieber/Infekt","label"],"kollaps_15":["Besteht Flüssigkeitsmangel oder starkes Erbrechen/Diarrhö?","Flüssigkeitsmangel oder starkes Erbrechen/Diarrhö","label"],"kollaps_16":["Besteht eine Schwangerschaft oder kürzliche Geburt?","Eine Schwangerschaft oder kürzliche Geburt","label"],"kollaps_17":["Ist eine Herzerkrankung bekannt?","Ist eine Herzerkrankung bekannt","quote"],"kollaps_18":["Nimmt die Person Blutdruck-/Herzmedikamente?","Nimmt die Person Blutdruck-/Herzmedikamente","quote"],"kollaps_19":["Gab es das schon einmal?","Gab es das schon einmal","quote"],"kollaps_20":["War der Kollaps während Belastung?","War der Kollaps während Belastung","quote"],"kollaps_21":["Gab es Vorzeichen wie Schwindel/Übelkeit?","Gab es Vorzeichen wie Schwindel/Übelkeit","quote"],"kollaps_22":["Ist die Person wieder vollständig wach?","Ist die Person wieder vollständig wach","quote"],"kollaps_23":["Besteht eine anhaltende Verwirrtheit?","Eine anhaltende Verwirrtheit","label"],"kollaps_24":["Besteht der Verdacht auf Vergiftung?","Der Verdacht auf Vergiftung","label"],"kollaps_25":["Ist der Zustand aktuell wieder schlechter geworden?","Ist der Zustand aktuell wieder schlechter geworden","quote"],"kollaps_26":["Wie ist der Verlauf?","Wie ist der Verlauf","quote"],"kopf_01":["Ist der Kopfschmerz plötzlich und maximal stark aufgetreten?","Ist der Kopfschmerz plötzlich und maximal stark aufgetreten","quote"],"kopf_02":["Bestehen neurologische Ausfälle?","Neurologische Ausfälle","label"],"kopf_03":["Bestehen Sprachstörungen?","Sprachstörungen","label"],"kopf_04":["Bestehen Sehstörungen?","Sehstörungen","label"],"kopf_05":["Bestehen Lähmungen/Taubheitsgefühle?","Lähmungen/Taubheitsgefühle","label"],"kopf_06":["Bestehen Nackensteifigkeit?","Nackensteifigkeit","label"],"kopf_07":["Besteht Fieber?","Fieber","label"],"kopf_08":["Gab es einen Kopfstoß/Sturz?","Gab es einen Kopfstoß/Sturz","quote"],"kopf_09":["Besteht Bewusstseinsstörung?","Bewusstseinsstörung","label"],"kopf_10":["Bestehen Krampfanfälle?","Krampfanfälle","label"],"kopf_11":["Bestehen Übelkeit/Erbrechen?","Übelkeit/Erbrechen","label"],"kopf_12":["Ist Migräne bekannt?","Ist Migräne bekannt","quote"],"kopf_13":["Ist der Schmerz anders als bekannte Kopfschmerzen?","Ist der Schmerz anders als bekannte Kopfschmerzen","quote"],"kopf_14":["Besteht eine Schwangerschaft oder kürzliche Geburt?","Eine Schwangerschaft oder kürzliche Geburt","label"],"kopf_15":["Nimmt die Person Blutverdünner?","Einnahme von Blutverdünnern","label"],"kopf_16":["Besteht hoher Blutdruck?","Hoher Blutdruck","label"],"kopf_17":["Besteht eine bekannte Gefäßerkrankung?","Eine bekannte Gefäßerkrankung","label"],"kopf_18":["Besteht eine Vergiftungsexposition?","Eine Vergiftungsexposition","label"],"kopf_19":["Ist der Schmerz nach Belastung aufgetreten?","Ist der Schmerz nach Belastung aufgetreten","quote"],"kopf_20":["Ist der Schmerz nach Husten/Pressen aufgetreten?","Ist der Schmerz nach Husten/Pressen aufgetreten","quote"],"kopf_21":["Besteht Licht-/Lärmempfindlichkeit?","Licht-/Lärmempfindlichkeit","label"],"kopf_22":["Besteht eine neue Wesensveränderung?","Eine neue Wesensveränderung","label"],"kopf_23":["Besteht Schwindel/Gleichgewichtsstörung?","Schwindel/Gleichgewichtsstörung","label"],"kopf_24":["Ist die Person aktuell ansprechbar?","Ist die Person aktuell ansprechbar","quote"],"kopf_25":["Wird der Kopfschmerz zunehmend stärker?","Wird der Kopfschmerz zunehmend stärker","quote"],"kopf_26":["Wie entwickelt sich der Kopfschmerz?","Wie entwickelt sich der Kopfschmerz","quote"],"krampf_01":["Krampft die Person aktuell noch?","Krampft die Person aktuell noch","quote"],"krampf_02":["Atmet die Person normal?","Atmet die Person normal","quote"],"krampf_03":["Ist die Person nach dem Anfall wieder ansprechbar?","Ist die Person nach dem Anfall wieder ansprechbar","quote"],"krampf_04":["Wie lange hat der Krampfanfall ungefähr gedauert?","Wie lange hat der Krampfanfall ungefähr gedauert","quote"],"krampf_05":["Gab es mehrere Anfälle hintereinander?","Gab es mehrere Anfälle hintereinander","quote"],"krampf_06":["Ist Epilepsie bekannt?","Ist Epilepsie bekannt","quote"],"krampf_07":["Gab es einen Sturz/Kopfstoß?","Gab es einen Sturz/Kopfstoß","quote"],"krampf_08":["Bestehen Verletzungen?","Verletzungen","label"],"krampf_09":["Besteht Fieber?","Fieber","label"],"krampf_10":["Besteht eine mögliche Vergiftung?","Eine mögliche Vergiftung","label"],"krampf_11":["Ist Diabetes bekannt?","Ist Diabetes bekannt","quote"],"krampf_12":["Wurde ein Blutzucker gemessen?","Wurde ein Blutzucker gemessen","quote"],"krampf_13":["Besteht eine Schwangerschaft oder kürzliche Geburt?","Eine Schwangerschaft oder kürzliche Geburt","label"],"krampf_14":["Bestehen neue neurologische Ausfälle?","Neue neurologische Ausfälle","label"],"krampf_15":["Bestehen starke Kopfschmerzen?","Starke Kopfschmerzen","label"],"krampf_16":["Hat die Person Medikamente gegen Epilepsie?","Hat die Person Medikamente gegen Epilepsie","quote"],"krampf_17":["Wurde das Medikament eingenommen?","Wurde das Medikament eingenommen","quote"],"krampf_18":["Gab es Schlafmangel/Alkoholentzug oder einen möglichen Trigger?","Gab es Schlafmangel/Alkoholentzug oder einen möglichen Trigger","quote"],"krampf_19":["Ist die Person nach dem Anfall ungewöhnlich lange bewusstseinsgestört?","Ist die Person nach dem Anfall ungewöhnlich lange bewusstseinsgestört","quote"],"krampf_20":["Bestehen Atemprobleme nach dem Anfall?","Atemprobleme nach dem Anfall","label"],"krampf_21":["Bestehen weitere Betroffene mit ähnlichen Symptomen?","Weitere Betroffene mit ähnlichen Symptomen","label"],"krampf_22":["Ist dies der erste bekannte Krampfanfall?","Ist dies der erste bekannte Krampfanfall","quote"],"krampf_23":["Bestehen wiederholte Zuckungen ohne vollständige Erholung?","Wiederholte Zuckungen ohne vollständige Erholung","label"],"krampf_24":["Ist die Person aktuell stabil?","Ist die Person aktuell stabil","quote"],"krampf_25":["Besteht eine relevante Vorerkrankung?","Eine relevante Vorerkrankung","label"],"krampf_26":["Wie ist der Verlauf?","Wie ist der Verlauf","quote"],"psyche_01":["Besteht aktuell eine Suizidabsicht oder droht Selbstverletzung?","Aktuell eine Suizidabsicht oder droht Selbstverletzung","label"],"psyche_02":["Wissen Sie, wie sich die Person selbst verletzen oder Suizid begehen möchte?","Wissen Sie, wie sich die Person selbst verletzen oder Suizid begehen möchte","quote"],"psyche_03":["Ist die Person aktuell allein?","Ist die Person aktuell allein","quote"],"psyche_04":["Besteht Fremdgefährdung?","Fremdgefährdung","label"],"psyche_05":["Ist die Person aggressiv oder stark erregt?","Ist die Person aggressiv oder stark erregt","quote"],"psyche_06":["Besteht eine akute psychotische Symptomatik?","Eine akute psychotische Symptomatik","label"],"psyche_07":["Hört oder sieht die Person Dinge, die andere nicht wahrnehmen?","Hört oder sieht die Person Dinge, die andere nicht wahrnehmen","quote"],"psyche_08":["Besteht starke Verwirrtheit?","Starke Verwirrtheit","label"],"psyche_11":["Bestehen körperliche Beschwerden zusätzlich?","Körperliche Beschwerden zusätzlich","label"],"psyche_12":["Besteht eine bekannte psychische Erkrankung?","Eine bekannte psychische Erkrankung","label"],"psyche_13":["Ist eine psychiatrische Behandlung bekannt?","Ist eine psychiatrische Behandlung bekannt","quote"],"psyche_14":["Gibt es einen aktuellen Auslöser/Konflikt?","Gibt es einen aktuellen Auslöser/Konflikt","quote"],"psyche_15":["Hat sich der Zustand plötzlich verändert?","Hat sich der Zustand plötzlich verändert","quote"],"psyche_16":["Ist die Person zugänglich für Gespräch?","Ist die Person zugänglich für Gespräch","quote"],"psyche_17":["Sind Waffen oder gefährliche Gegenstände erreichbar?","Sind Waffen oder gefährliche Gegenstände erreichbar","quote"],"psyche_18":["Sind Kinder/andere gefährdete Personen vor Ort?","Sind Kinder/andere gefährdete Personen vor Ort","quote"],"psyche_19":["Besteht eine konkrete Zeit-/Ortsangabe für eine Selbstgefährdung?","Eine konkrete Zeit-/Ortsangabe für eine Selbstgefährdung","label"],"psyche_20":["Besteht eine Vergiftungs-/Überdosierungsmöglichkeit?","Eine Vergiftungs-/Überdosierungsmöglichkeit","label"],"psyche_21":["Bestehen Bewusstseinsstörungen?","Bewusstseinsstörungen","label"],"psyche_22":["Bestehen Krampfanfälle?","Krampfanfälle","label"],"psyche_23":["Bestehen Atemprobleme?","Atemprobleme","label"],"psyche_24":["Bestehen Brustschmerzen?","Brustschmerzen","label"],"psyche_25":["Ist die Lage aktuell eskalierend?","Ist die Lage aktuell eskalierend","quote"],"psyche_26":["Wie entwickelt sich die Situation?","Wie entwickelt sich die Situation","quote"],"schmerz_01":["Ist der Schmerz aktuell stark oder sehr stark?","Ist der Schmerz aktuell stark oder sehr stark","quote"],"schmerz_02":["Begann der Schmerz plötzlich?","Begann der Schmerz plötzlich","quote"],"schmerz_03":["Ist der Schmerz neu oder ungewöhnlich?","Ist der Schmerz neu oder ungewöhnlich","quote"],"schmerz_04":["Bestehen gleichzeitig Atemnot?","Gleichzeitig Atemnot","label"],"schmerz_05":["Bestehen Brustschmerzen?","Brustschmerzen","label"],"schmerz_06":["Bestehen Bauchschmerzen?","Bauchschmerzen","label"],"schmerz_07":["Bestehen neurologische Auffälligkeiten?","Neurologische Auffälligkeiten","label"],"schmerz_08":["Bestehen Kreislaufprobleme?","Kreislaufprobleme","label"],"schmerz_09":["Bestehen Fieber/Infektzeichen?","Fieber/Infektzeichen","label"],"schmerz_10":["Gab es einen Unfall/Trauma?","Gab es einen Unfall/Trauma","quote"],"schmerz_11":["Ist eine Schwangerschaft möglich?","Ist eine Schwangerschaft möglich","quote"],"schmerz_12":["Besteht eine bekannte relevante Vorerkrankung?","Eine bekannte relevante Vorerkrankung","label"],"schmerz_13":["Wurde bereits ein Schmerzmittel genommen?","Wurde bereits ein Schmerzmittel genommen","quote"],"schmerz_14":["Hat sich der Schmerz trotz Maßnahmen verstärkt?","Hat sich der Schmerz trotz Maßnahmen verstärkt","quote"],"schmerz_15":["Bestehen Blutungen?","Blutungen","label"],"schmerz_16":["Bestehen Erbrechen/Übelkeit?","Erbrechen/Übelkeit","label"],"schmerz_17":["Bestehen Probleme beim Wasserlassen?","Probleme beim Wasserlassen","label"],"schmerz_18":["Bestehen Bewegungseinschränkungen?","Bewegungseinschränkungen","label"],"schmerz_19":["Bestehen Taubheit/Kraftverlust?","Taubheit/Kraftverlust","label"],"schmerz_20":["Bestehen Hautveränderungen?","Hautveränderungen","label"],"schmerz_21":["Besteht ein bekannter chronischer Schmerz?","Ein bekannter chronischer Schmerz","label"],"schmerz_22":["Ist der Schmerz bei Belastung stärker?","Ist der Schmerz bei Belastung stärker","quote"],"schmerz_23":["Ist der Schmerz atemabhängig?","Ist der Schmerz atemabhängig","quote"],"schmerz_24":["Ist der Schmerz kolikartig?","Ist der Schmerz kolikartig","quote"],"schmerz_25":["Ist der Schmerz lokal begrenzt?","Ist der Schmerz lokal begrenzt","quote"],"schmerz_26":["Wie entwickelt sich der Schmerz?","Wie entwickelt sich der Schmerz","quote"],"unklar_01":["Ist die Person aktuell wach und ansprechbar?","Ist die Person aktuell wach und ansprechbar","quote"],"unklar_02":["Kann die Person sprechen?","Sprechfähigkeit","label"],"unklar_03":["Atmet die Person normal?","Atmet die Person normal","quote"],"unklar_04":["Bestehen sichtbare Verletzungen?","Sichtbare Verletzungen","label"],"unklar_05":["Bestehen Blutungen?","Blutungen","label"],"unklar_06":["Bestehen Atemprobleme?","Atemprobleme","label"],"unklar_07":["Bestehen Brustschmerzen?","Brustschmerzen","label"],"unklar_08":["Bestehen Bauchschmerzen?","Bauchschmerzen","label"],"unklar_09":["Bestehen neurologische Auffälligkeiten?","Neurologische Auffälligkeiten","label"],"unklar_10":["Bestehen Krampfanfälle?","Krampfanfälle","label"],"unklar_11":["Besteht eine Vergiftungsmöglichkeit?","Eine Vergiftungsmöglichkeit","label"],"unklar_12":["Besteht ein Unfallgeschehen?","Ein Unfallgeschehen","label"],"unklar_13":["Besteht Feuer/Rauch/Gefahrstoffkontakt?","Feuer/Rauch/Gefahrstoffkontakt","label"],"unklar_14":["Sind mehrere Personen betroffen?","Sind mehrere Personen betroffen","quote"],"unklar_15":["Ist die Ursache weiterhin unbekannt?","Ist die Ursache weiterhin unbekannt","quote"],"unklar_16":["Besteht eine akute Verschlechterung?","Eine akute Verschlechterung","label"],"unklar_17":["Ist der Aufenthaltsort sicher?","Ist der Aufenthaltsort sicher","quote"],"unklar_18":["Bestehen weitere Gefahren für Helfer?","Weitere Gefahren für Helfer","label"],"unklar_19":["Ist eine Person eingeschlossen/eingeklemmt?","Ist eine Person eingeschlossen/eingeklemmt","quote"],"unklar_20":["Besteht eine mögliche psychische Krise?","Eine mögliche psychische Krise","label"],"unklar_21":["Besteht eine Schwangerschaftsmöglichkeit?","Eine Schwangerschaftsmöglichkeit","label"],"unklar_22":["Besteht eine relevante Vorerkrankung?","Eine relevante Vorerkrankung","label"],"unklar_23":["Wurde Alkohol/Drogenkonsum beobachtet?","Wurde Alkohol/Drogenkonsum beobachtet","quote"],"unklar_24":["Wurde eine unbekannte Substanz aufgenommen?","Wurde eine unbekannte Substanz aufgenommen","quote"],"unklar_25":["Bestehen mehrere ähnlich erkrankte Personen?","Mehrere ähnlich erkrankte Personen","label"],"unklar_26":["Wie ist die Situation aktuell?","Wie ist die Situation aktuell","quote"],"vergiftung_01":["Wurde eine Substanz aufgenommen/eingeatmet/über die Haut aufgenommen?","Wurde eine Substanz aufgenommen/eingeatmet/über die Haut aufgenommen","quote"],"vergiftung_02":["Ist die Substanz bekannt?","Ist die Substanz bekannt","quote"],"vergiftung_03":["Ist die Menge ungefähr bekannt?","Ist die Menge ungefähr bekannt","quote"],"vergiftung_04":["Ist der Aufnahmezeitpunkt bekannt?","Ist der Aufnahmezeitpunkt bekannt","quote"],"vergiftung_05":["Bestehen Bewusstseinsstörungen?","Bewusstseinsstörungen","label"],"vergiftung_06":["Bestehen Atemprobleme?","Atemprobleme","label"],"vergiftung_07":["Bestehen Krampfanfälle?","Krampfanfälle","label"],"vergiftung_08":["Bestehen Erbrechen oder Bauchbeschwerden?","Erbrechen oder Bauchbeschwerden","label"],"vergiftung_09":["Bestehen Herzrhythmus-/Kreislaufprobleme?","Herzrhythmus-/Kreislaufprobleme","label"],"vergiftung_10":["Bestehen auffällige Pupillen oder Sehstörungen?","Auffällige Pupillen oder Sehstörungen","label"],"vergiftung_11":["Bestehen Halluzinationen/Verwirrtheit?","Halluzinationen/Verwirrtheit","label"],"vergiftung_12":["Besteht eine Pilzaufnahme?","Eine Pilzaufnahme","label"],"vergiftung_13":["Wurde Fliegen-/Pantherpilz oder ein unbekannter Pilz gegessen?","Wurde Fliegen-/Pantherpilz oder ein unbekannter Pilz gegessen","quote"],"vergiftung_14":["Bestehen nach Pilzaufnahme Schwindel, Halluzinationen, Unruhe oder starke Müdigkeit?","Nach Pilzaufnahme Schwindel, Halluzinationen, Unruhe oder starke Müdigkeit","label"],"vergiftung_15":["Besteht eine Medikamentenüberdosierung?","Eine Medikamentenüberdosierung","label"],"vergiftung_16":["Besteht Drogenkonsum?","Drogenkonsum","label"],"vergiftung_17":["Besteht Alkoholintoxikation?","Alkoholintoxikation","label"],"vergiftung_18":["Besteht Kohlenmonoxid-/Rauchgasverdacht?","Kohlenmonoxid-/Rauchgasverdacht","label"],"vergiftung_19":["Sind weitere Personen betroffen?","Sind weitere Personen betroffen","quote"],"vergiftung_20":["Ist der Kontakt mit der Substanz beendet?","Ist der Kontakt mit der Substanz beendet","quote"],"vergiftung_21":["Liegt die Verpackung/Produktinformation vor?","Liegt die Verpackung/Produktinformation vor","quote"],"vergiftung_22":["Bestehen Haut-/Augenkontakte?","Haut-/Augenkontakte","label"],"vergiftung_23":["Bestehen Verätzungszeichen?","Verätzungszeichen","label"],"vergiftung_24":["Ist die Person nach der Aufnahme kollabiert?","Ist die Person nach der Aufnahme kollabiert","quote"],"vergiftung_25":["Besteht eine Schwangerschaft?","Eine Schwangerschaft","label"],"vergiftung_26":["Wie entwickelt sich die Vergiftungssymptomatik?","Wie entwickelt sich die Vergiftungssymptomatik","quote"],"verletzung_01":["Ist eine Person verletzt?","Ist eine Person verletzt","quote"],"verletzung_02":["Ist die Verletzung lebensbedrohlich wirkend?","Ist die Verletzung lebensbedrohlich wirkend","quote"],"verletzung_03":["Besteht eine starke Blutung?","Eine starke Blutung","label"],"verletzung_04":["Bestehen Atemprobleme?","Atemprobleme","label"],"verletzung_05":["Bestehen Bewusstseinsstörungen?","Bewusstseinsstörungen","label"],"verletzung_06":["Gab es einen Kopfstoß?","Gab es einen Kopfstoß","quote"],"verletzung_07":["Bestehen neurologische Ausfälle?","Neurologische Ausfälle","label"],"verletzung_08":["Besteht eine sichtbare Fehlstellung?","Eine sichtbare Fehlstellung","label"],"verletzung_09":["Ist eine Extremität nicht normal beweglich?","Ist eine Extremität nicht normal beweglich","quote"],"verletzung_10":["Bestehen Taubheit/Kribbeln oder Kraftverlust?","Taubheit/Kribbeln oder Kraftverlust","label"],"verletzung_11":["Ist die Extremität blass/blau/kalt?","Ist die Extremität blass/blau/kalt","quote"],"verletzung_12":["Bestehen starke Schmerzen?","Starke Schmerzen","label"],"verletzung_13":["Besteht eine offene Wunde?","Eine offene Wunde","label"],"verletzung_14":["Besteht ein Fremdkörper?","Ein Fremdkörper","label"],"verletzung_15":["Gab es einen Sturz aus größerer Höhe?","Gab es einen Sturz aus größerer Höhe","quote"],"verletzung_16":["Gab es einen Verkehrsunfall?","Gab es einen Verkehrsunfall","quote"],"verletzung_17":["Gab es einen Stromunfall?","Gab es einen Stromunfall","quote"],"verletzung_18":["Gab es eine Verbrennung/Verätzung?","Gab es eine Verbrennung/Verätzung","quote"],"verletzung_19":["Besteht eine mögliche Wirbelsäulenverletzung?","Eine mögliche Wirbelsäulenverletzung","label"],"verletzung_20":["Besteht eine mögliche Beckenverletzung?","Eine mögliche Beckenverletzung","label"],"verletzung_21":["Besteht eine Schwangerschaft?","Eine Schwangerschaft","label"],"verletzung_22":["Ist die Person eingeklemmt/eingeschlossen?","Ist die Person eingeklemmt/eingeschlossen","quote"],"verletzung_23":["Bestehen mehrere Verletzte?","Mehrere Verletzte","label"],"verletzung_24":["Wurde bereits Erste Hilfe geleistet?","Wurde bereits Erste Hilfe geleistet","quote"],"verletzung_25":["Hat sich der Zustand verschlechtert?","Hat sich der Zustand verschlechtert","quote"],"verletzung_26":["Wie entwickelt sich die Verletzungssituation?","Wie entwickelt sich die Verletzungssituation","quote"],"arbeitsunfall_01":["Ist die Person bei einem Arbeits-/Betriebs-/Schulunfall verletzt worden?","Ist die Person bei einem Arbeits-/Betriebs-/Schulunfall verletzt worden","quote"],"arbeitsunfall_02":["Besteht akute Lebensgefahr?","Akute Lebensgefahr","label"],"arbeitsunfall_03":["Bestehen starke Blutungen?","Starke Blutungen","label"],"arbeitsunfall_04":["Bestehen Atemprobleme?","Atemprobleme","label"],"arbeitsunfall_05":["Bestehen Bewusstseinsstörungen?","Bewusstseinsstörungen","label"],"arbeitsunfall_06":["Besteht Einklemmung/Einschluss?","Einklemmung/Einschluss","label"],"arbeitsunfall_07":["Besteht Gefahr durch Maschinen/Anlagen?","Gefahr durch Maschinen/Anlagen","label"],"arbeitsunfall_08":["Ist elektrische Energie beteiligt?","Ist elektrische Energie beteiligt","quote"],"arbeitsunfall_09":["Sind Gefahrstoffe/Chemikalien beteiligt?","Sind Gefahrstoffe/Chemikalien beteiligt","quote"],"arbeitsunfall_10":["Besteht Absturz-/Sturzgefahr?","Absturz-/Sturzgefahr","label"],"arbeitsunfall_11":["Bestehen Kopf-/Wirbelsäulenverletzungen?","Kopf-/Wirbelsäulenverletzungen","label"],"arbeitsunfall_12":["Bestehen starke Schmerzen?","Starke Schmerzen","label"],"arbeitsunfall_13":["Bestehen Verbrennungen/Verätzungen?","Verbrennungen/Verätzungen","label"],"arbeitsunfall_14":["Bestehen neurologische Ausfälle?","Neurologische Ausfälle","label"],"arbeitsunfall_15":["Besteht eine sichtbare Fehlstellung?","Eine sichtbare Fehlstellung","label"],"arbeitsunfall_16":["Bestehen mehrere Verletzte?","Mehrere Verletzte","label"],"arbeitsunfall_17":["Ist die Gefahrenquelle abgeschaltet/gesichert?","Ist die Gefahrenquelle abgeschaltet/gesichert","quote"],"arbeitsunfall_18":["Sind weitere Personen gefährdet?","Sind weitere Personen gefährdet","quote"],"arbeitsunfall_19":["Bestehen Rauch/Gas/Dämpfe?","Rauch/Gas/Dämpfe","label"],"arbeitsunfall_20":["Besteht Absturz aus Höhe?","Absturz aus Höhe","label"],"arbeitsunfall_21":["Besteht Quetsch-/Einklemmmechanismus?","Quetsch-/Einklemmmechanismus","label"],"arbeitsunfall_22":["Besteht Stromdurchtritt/-kontakt?","Stromdurchtritt/-kontakt","label"],"arbeitsunfall_23":["Besteht Kontakt mit heißem Material?","Kontakt mit heißem Material","label"],"arbeitsunfall_24":["Besteht eine Maschinenverletzung?","Eine Maschinenverletzung","label"],"arbeitsunfall_25":["Ist der Rettungsweg frei?","Ist der Rettungsweg frei","quote"],"arbeitsunfall_26":["Wie entwickelt sich die Lage?","Wie entwickelt sich die Lage","quote"],"bauch_ileus_1":["Welche Aussage passt zum Stuhlgang/Windabgang?","Welche Aussage passt zum Stuhlgang/Windabgang","quote"],"bauch_ileus_2":["Besteht stark aufgeblähter Bauch?","Stark aufgeblähter Bauch","label"],"bauch_ileus_3":["Ist das Erbrechen wiederholt oder fäkal wirkend?","Ist das Erbrechen wiederholt oder fäkal wirkend","quote"],"bauch_ileus_4":["Gab es frühere Bauchoperationen?","Gab es frühere Bauchoperationen","quote"],"bauch_ileus_5":["Besteht ein bekannter Leisten-/Narbenbruch?","Ein bekannter Leisten-/Narbenbruch","label"],"bauch_ileus_6":["Sind die Schmerzen kolikartig und wellenförmig?","Sind die Schmerzen kolikartig und wellenförmig","quote"],"bauch_ileus_7":["Besteht der Verdacht auf Ileus/Darmverschluss?","Der Verdacht auf Ileus/Darmverschluss","label"],"bauch_ileus_8":["Besteht nach sehr großer Menge Orangen/Mandarinen eine ausgeprägte Obstipation oder Bauchdistension?","Nach sehr großer Menge Orangen/Mandarinen eine ausgeprägte Obstipation oder Bauchdistension","label"],"bauch_ileus_9":["Wurde bereits ein Abführmittel eingenommen?","Wurde bereits ein Abführmittel eingenommen","quote"],"bauch_ileus_10":["Hat sich der Zustand seit Beginn deutlich verschlechtert?","Hat sich der Zustand seit Beginn deutlich verschlechtert","quote"],"vergiftung_pantherina_1":["Wann wurden Pilze ungefähr gegessen?","Wann wurden Pilze ungefähr gegessen","quote"],"vergiftung_pantherina_2":["Handelte es sich möglicherweise um Fliegenpilz/Pantherpilz?","Handelte es sich möglicherweise um Fliegenpilz/Pantherpilz","quote"],"vergiftung_pantherina_3":["Bestehen Schwindel, Verwirrtheit oder Halluzinationen?","Schwindel, Verwirrtheit oder Halluzinationen","label"],"vergiftung_pantherina_4":["Bestehen wechselnde Unruhe und Müdigkeit/Benommenheit?","Wechselnde Unruhe und Müdigkeit/Benommenheit","label"],"vergiftung_pantherina_5":["Bestehen Zuckungen/Krampfanfälle?","Zuckungen/Krampfanfälle","label"],"vergiftung_pantherina_6":["Sind die Pupillen auffällig weit oder besteht Sehstörung?","Sind die Pupillen auffällig weit oder besteht Sehstörung","quote"],"vergiftung_pantherina_7":["Besteht Atemdepression oder ungewöhnlich langsame Atmung?","Atemdepression oder ungewöhnlich langsame Atmung","label"],"vergiftung_pantherina_8":["Bestehen Übelkeit/Erbrechen/Bauchbeschwerden?","Übelkeit/Erbrechen/Bauchbeschwerden","label"],"vergiftung_pantherina_9":["Sind Pilzreste oder Verpackung vorhanden?","Sind Pilzreste oder Verpackung vorhanden","quote"],"vergiftung_pantherina_10":["Sind weitere Personen nach derselben Mahlzeit betroffen?","Sind weitere Personen nach derselben Mahlzeit betroffen","quote"],"allergie_sub":["Was war der wahrscheinlichste Auslöser?","Was war der wahrscheinlichste Auslöser","quote"],"atem_sub":["Welche Atemsituation steht im Vordergrund?","Welche Atemsituation steht im Vordergrund","quote"],"bauch_sub":["Welcher Bereich steht im Vordergrund?","Welcher Bereich steht im Vordergrund","quote"],"bewusstsein_sub":["Welche Bewusstseinsveränderung steht im Vordergrund?","Welche Bewusstseinsveränderung steht im Vordergrund","quote"],"brust_sub":["Welcher Brustschmerzcharakter passt am ehesten?","Welcher Brustschmerzcharakter passt am ehesten","quote"],"erkrankung_sub":["Welche Beschwerden stehen im Vordergrund?","Welche Beschwerden stehen im Vordergrund","quote"],"geburt_sub":["Welche geburtshilfliche Situation steht im Vordergrund?","Welche geburtshilfliche Situation steht im Vordergrund","quote"],"neuro_sub":["Welches neurologische Leitsymptom steht im Vordergrund?","Welches neurologische Leitsymptom steht im Vordergrund","quote"],"herzrhythmus_sub":["Welche Rhythmusstörung wird beschrieben?","Welche Rhythmusstörung wird beschrieben","quote"],"hitze_sub":["Welches Problem steht im Vordergrund?","Welches Problem steht im Vordergrund","quote"],"kollaps_sub":["Wie wird das Ereignis beschrieben?","Wie wird das Ereignis beschrieben","quote"],"kopf_sub":["Welcher Kopfschmerztyp wird beschrieben?","Welcher Kopfschmerztyp wird beschrieben","quote"],"krampf_sub":["Welche Krampfsituation liegt vor?","Welche Krampfsituation liegt vor","quote"],"psyche_sub":["Welche Situation steht im Vordergrund?","Welche Situation steht im Vordergrund","quote"],"schmerz_sub":["Wo befindet sich der Schmerz hauptsächlich?","Wo befindet sich der Schmerz hauptsächlich","quote"],"unklar_sub":["Was lässt sich aktuell am ehesten einordnen?","Was lässt sich aktuell am ehesten einordnen","quote"],"verletzung_sub":["Welche Verletzungsart steht im Vordergrund?","Welche Verletzungsart steht im Vordergrund","quote"],"arbeitsunfall_sub":["Welche Unfallart steht im Vordergrund?","Welche Unfallart steht im Vordergrund","quote"],"allergie_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"allergie_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"allergie_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"allergie_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"allergie_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"allergie_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"allergie_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"allergie_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"allergie_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"allergie_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"allergie_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"allergie_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"allergie_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"allergie_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"allergie_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"atem_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"atem_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"atem_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"atem_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"atem_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"atem_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"atem_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"atem_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"atem_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"atem_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"atem_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"atem_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"atem_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"atem_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"atem_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"atem_t6_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"atem_t6_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"atem_t6_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"bauch_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"bauch_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"bauch_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"bauch_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"bauch_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"bauch_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"bauch_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"bauch_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"bauch_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"bauch_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"bauch_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"bauch_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"bauch_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"bauch_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"bauch_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"bauch_t6_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"bauch_t6_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"bauch_t6_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"bauch_t7_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"bauch_t7_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"bauch_t7_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"bewusstsein_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"bewusstsein_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"bewusstsein_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"bewusstsein_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"bewusstsein_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"bewusstsein_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"bewusstsein_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"bewusstsein_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"bewusstsein_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"bewusstsein_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"bewusstsein_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"bewusstsein_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"bewusstsein_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"bewusstsein_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"bewusstsein_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"brust_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"brust_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"brust_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"brust_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"brust_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"brust_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"brust_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"brust_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"brust_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"brust_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"brust_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"brust_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"brust_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"brust_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"brust_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"erkrankung_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"erkrankung_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"erkrankung_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"erkrankung_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"erkrankung_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"erkrankung_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"erkrankung_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"erkrankung_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"erkrankung_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"erkrankung_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"erkrankung_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"erkrankung_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"erkrankung_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"erkrankung_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"erkrankung_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"geburt_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"geburt_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"geburt_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"geburt_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"geburt_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"geburt_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"geburt_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"geburt_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"geburt_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"geburt_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"geburt_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"geburt_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"geburt_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"geburt_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"geburt_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"geburt_t6_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"geburt_t6_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"geburt_t6_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"neuro_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"neuro_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"neuro_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"neuro_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"neuro_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"neuro_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"neuro_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"neuro_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"neuro_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"neuro_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"neuro_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"neuro_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"neuro_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"neuro_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"neuro_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"neuro_t6_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"neuro_t6_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"neuro_t6_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"neuro_t7_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"neuro_t7_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"neuro_t7_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"herzrhythmus_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"herzrhythmus_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"herzrhythmus_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"herzrhythmus_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"herzrhythmus_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"herzrhythmus_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"herzrhythmus_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"herzrhythmus_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"herzrhythmus_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"herzrhythmus_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"herzrhythmus_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"herzrhythmus_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"herzrhythmus_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"herzrhythmus_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"herzrhythmus_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"hitze_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"hitze_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"hitze_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"hitze_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"hitze_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"hitze_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"hitze_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"hitze_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"hitze_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"hitze_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"hitze_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"hitze_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"hitze_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"hitze_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"hitze_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"kollaps_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"kollaps_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"kollaps_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"kollaps_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"kollaps_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"kollaps_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"kollaps_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"kollaps_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"kollaps_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"kollaps_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"kollaps_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"kollaps_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"kollaps_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"kollaps_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"kollaps_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"kopf_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"kopf_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"kopf_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"kopf_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"kopf_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"kopf_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"kopf_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"kopf_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"kopf_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"kopf_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"kopf_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"kopf_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"kopf_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"kopf_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"kopf_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"kopf_t6_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"kopf_t6_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"kopf_t6_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"krampf_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"krampf_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"krampf_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"krampf_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"krampf_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"krampf_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"krampf_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"krampf_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"krampf_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"krampf_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"krampf_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"krampf_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"krampf_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"krampf_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"krampf_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"psyche_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"psyche_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"psyche_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"psyche_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"psyche_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"psyche_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"psyche_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"psyche_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"psyche_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"psyche_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"psyche_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"psyche_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"psyche_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"psyche_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"psyche_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"schmerz_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"schmerz_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"schmerz_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"schmerz_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"schmerz_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"schmerz_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"schmerz_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"schmerz_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"schmerz_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"schmerz_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"schmerz_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"schmerz_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"schmerz_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"schmerz_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"schmerz_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"schmerz_t6_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"schmerz_t6_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"schmerz_t6_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"unklar_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"unklar_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"unklar_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"unklar_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"unklar_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"unklar_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"unklar_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"unklar_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"unklar_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"unklar_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"unklar_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"unklar_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"unklar_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"unklar_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"unklar_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"verletzung_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"verletzung_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"verletzung_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"verletzung_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"verletzung_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"verletzung_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"verletzung_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"verletzung_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"verletzung_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"verletzung_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"verletzung_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"verletzung_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"verletzung_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"verletzung_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"verletzung_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"verletzung_t6_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"verletzung_t6_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"verletzung_t6_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"verletzung_t7_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"verletzung_t7_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"verletzung_t7_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"arbeitsunfall_t1_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"arbeitsunfall_t1_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"arbeitsunfall_t1_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"arbeitsunfall_t2_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"arbeitsunfall_t2_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"arbeitsunfall_t2_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"arbeitsunfall_t3_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"arbeitsunfall_t3_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"arbeitsunfall_t3_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"arbeitsunfall_t4_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"arbeitsunfall_t4_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"arbeitsunfall_t4_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"arbeitsunfall_t5_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"arbeitsunfall_t5_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"arbeitsunfall_t5_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"arbeitsunfall_t6_1":["Bestehen aktuell starke Beschwerden in diesem Bereich?","Aktuell starke Beschwerden in diesem Bereich","label"],"arbeitsunfall_t6_2":["Begann das Problem plötzlich?","Plötzlicher Beginn","label"],"arbeitsunfall_t6_3":["Hat sich der Zustand seit Beginn verschlechtert?","Verschlechterung seit Beginn","label"],"verdachtsdiagnose":["Welche Verdachtsdiagnose / vermutete Ursache soll übernommen werden?","Welche Verdachtsdiagnose / vermutete Ursache soll übernommen werden","quote"],"blut_ogib_01":["Ist der Stuhl schwarz/teerartig?","Ist der Stuhl schwarz/teerartig","quote"],"blut_ogib_02":["Bestehen Oberbauchschmerzen?","Oberbauchschmerzen","label"],"blut_ogib_03":["Besteht eine bekannte Magenerkrankung?","Eine bekannte Magenerkrankung","label"],"blut_ogib_04":["Besteht eine bekannte Leberzirrhose?","Eine bekannte Leberzirrhose","label"],"blut_ogib_05":["Sind Ösophagus-/Magenvarizen bekannt?","Sind Ösophagus-/Magenvarizen bekannt","quote"],"blut_ogib_06":["Gab es starkes Würgen/Erbrechen vor Blutbeginn?","Gab es starkes Würgen/Erbrechen vor Blutbeginn","quote"],"blut_ogib_07":["Nimmt die Person Blutverdünner?","Einnahme von Blutverdünnern","label"],"blut_ogib_08":["Bestehen Schwindel/Kollapszeichen?","Schwindel/Kollapszeichen","label"],"blut_ogib_09":["Ist die Blutung aktuell zunehmend?","Ist die Blutung aktuell zunehmend","quote"],"blut_ogib_10":["Gab es eine frühere obere GI-Blutung?","Gab es eine frühere obere GI-Blutung","quote"],"blut_ugib_01":["Ist das Blut hellrot oder dunkelrot?","Ist das Blut hellrot oder dunkelrot","quote"],"blut_ugib_02":["Bestehen Unterbauchschmerzen?","Unterbauchschmerzen","label"],"blut_ugib_03":["Sind Divertikel bekannt?","Sind Divertikel bekannt","quote"],"blut_ugib_04":["Ist eine chronische Darmerkrankung bekannt?","Ist eine chronische Darmerkrankung bekannt","quote"],"blut_ugib_05":["Bestehen Hämorrhoiden?","Hämorrhoiden","label"],"blut_ugib_06":["Bestehen kolikartige Schmerzen?","Kolikartige Schmerzen","label"],"blut_ugib_07":["Nimmt die Person Blutverdünner?","Einnahme von Blutverdünnern","label"],"blut_ugib_08":["Bestehen Kreislaufprobleme?","Kreislaufprobleme","label"],"blut_ugib_09":["Ist die Blutung zunehmend?","Ist die Blutung zunehmend","quote"],"blut_ugib_10":["Gab es frühere Darmblutungen?","Gab es frühere Darmblutungen","quote"],"blut_hematem_01":["Ist das Blut hellrot?","Ist das Blut hellrot","quote"],"blut_hematem_02":["Ist das Erbrochene kaffeesatzartig/dunkel?","Ist das Erbrochene kaffeesatzartig/dunkel","quote"],"blut_hematem_03":["Bestehen Oberbauchschmerzen?","Oberbauchschmerzen","label"],"blut_hematem_04":["Besteht eine Lebererkrankung?","Eine Lebererkrankung","label"],"blut_hematem_05":["Sind Varizen bekannt?","Sind Varizen bekannt","quote"],"blut_hematem_06":["Gab es starkes Würgen vor der Blutung?","Gab es starkes Würgen vor der Blutung","quote"],"blut_hematem_07":["Nimmt die Person Blutverdünner?","Einnahme von Blutverdünnern","label"],"blut_hematem_08":["Bestehen Schwindel/Kollapszeichen?","Schwindel/Kollapszeichen","label"],"blut_hematem_09":["Ist die Blutung noch aktiv?","Ist die Blutung noch aktiv","quote"],"blut_hematem_10":["Gab es eine frühere Blutung?","Gab es eine frühere Blutung","quote"],"blut_anal_01":["Ist das Blut hellrot?","Ist das Blut hellrot","quote"],"blut_anal_02":["Bestehen Schmerzen beim Stuhlgang?","Schmerzen beim Stuhlgang","label"],"blut_anal_03":["Sind Hämorrhoiden bekannt?","Sind Hämorrhoiden bekannt","quote"],"blut_anal_04":["Bestehen starke Bauchschmerzen?","Starke Bauchschmerzen","label"],"blut_anal_05":["Ist die Blutmenge größer als wenige Tropfen?","Ist die Blutmenge größer als wenige Tropfen","quote"],"blut_anal_06":["Ist die Blutung wiederholt?","Ist die Blutung wiederholt","quote"],"blut_anal_07":["Nimmt die Person Blutverdünner?","Einnahme von Blutverdünnern","label"],"blut_anal_08":["Besteht Fieber?","Fieber","label"],"blut_anal_09":["Ist eine Darmerkrankung bekannt?","Ist eine Darmerkrankung bekannt","quote"],"blut_anal_10":["Besteht zusätzlich schwarzer Stuhl?","Zusätzlich schwarzer Stuhl","label"],"blut_gyn_01":["Besteht eine Schwangerschaftsmöglichkeit?","Eine Schwangerschaftsmöglichkeit","label"],"blut_gyn_02":["Ist die Blutung stärker als eine normale Regelblutung?","Ist die Blutung stärker als eine normale Regelblutung","quote"],"blut_gyn_03":["Bestehen Unterbauchschmerzen?","Unterbauchschmerzen","label"],"blut_gyn_04":["Bestehen Wehen?","Wehen","label"],"blut_gyn_05":["Ist eine kürzliche Geburt/Fehlgeburt bekannt?","Ist eine kürzliche Geburt/Fehlgeburt bekannt","quote"],"blut_gyn_06":["Bestehen Schwindel/Kollapszeichen?","Schwindel/Kollapszeichen","label"],"blut_gyn_07":["Besteht eine bekannte gynäkologische Erkrankung?","Eine bekannte gynäkologische Erkrankung","label"],"blut_gyn_08":["Nimmt die Person Blutverdünner?","Einnahme von Blutverdünnern","label"],"blut_gyn_09":["Besteht Fieber?","Fieber","label"],"blut_gyn_10":["Ist die Blutung zunehmend?","Ist die Blutung zunehmend","quote"],"blut_uro_01":["Ist Blut im Urin sichtbar?","Ist Blut im Urin sichtbar","quote"],"blut_uro_02":["Bestehen Schmerzen beim Wasserlassen?","Schmerzen beim Wasserlassen","label"],"blut_uro_03":["Bestehen Flanken-/Nierenschmerzen?","Flanken-/Nierenschmerzen","label"],"blut_uro_04":["Besteht Fieber?","Fieber","label"],"blut_uro_05":["Ist eine Nierenerkrankung bekannt?","Ist eine Nierenerkrankung bekannt","quote"],"blut_uro_06":["Sind Blutgerinnsel im Urin sichtbar?","Sind Blutgerinnsel im Urin sichtbar","quote"],"blut_uro_07":["Besteht ein Harnkatheter?","Ein Harnkatheter","label"],"blut_uro_08":["Trat die Blutung nach einem Eingriff auf?","Trat die Blutung nach einem Eingriff auf","quote"],"blut_uro_09":["Nimmt die Person Blutverdünner?","Einnahme von Blutverdünnern","label"],"blut_uro_10":["Besteht eine Harnverhaltung?","Eine Harnverhaltung","label"],"blut_hno_01":["Ist es eine Nasenblutung?","Ist es eine Nasenblutung","quote"],"blut_hno_02":["Besteht eine starke Rachenblutung?","Eine starke Rachenblutung","label"],"blut_hno_03":["Bestehen Atemprobleme?","Atemprobleme","label"],"blut_hno_04":["Bestehen Schluckprobleme?","Schluckprobleme","label"],"blut_hno_05":["Ist die Blutung weiterhin aktiv?","Ist die Blutung weiterhin aktiv","quote"],"blut_hno_06":["Gab es eine Gesichts-/Halsverletzung?","Gab es eine Gesichts-/Halsverletzung","quote"],"blut_hno_07":["Nimmt die Person Blutverdünner?","Einnahme von Blutverdünnern","label"],"blut_hno_08":["Besteht eine Gerinnungsstörung?","Eine Gerinnungsstörung","label"],"blut_hno_09":["Bestehen Schwindel/Kollapszeichen?","Schwindel/Kollapszeichen","label"],"blut_hno_10":["Ist Blut in den Atemwegen?","Ist Blut in den Atemwegen","quote"],"blut_varizen_01":["Blutet eine sichtbare Beinvarize?","Blutet eine sichtbare Beinvarize","quote"],"blut_varizen_02":["Ist die Blutung durch Druck kontrollierbar?","Ist die Blutung durch Druck kontrollierbar","quote"],"blut_varizen_03":["Ist eine ausgeprägte Varikose bekannt?","Ist eine ausgeprägte Varikose bekannt","quote"],"blut_varizen_04":["Nimmt die Person Blutverdünner?","Einnahme von Blutverdünnern","label"],"blut_varizen_05":["Bestehen Schwindel/Kollapszeichen?","Schwindel/Kollapszeichen","label"],"blut_varizen_06":["Ist die Blutung wiederholt aufgetreten?","Ist die Blutung wiederholt aufgetreten","quote"],"blut_varizen_07":["Gab es schon frühere Varizenblutungen?","Gab es schon frühere Varizenblutungen","quote"],"blut_varizen_08":["Ist die Blutungsstelle gut erreichbar?","Ist die Blutungsstelle gut erreichbar","quote"],"blut_varizen_09":["Ist die Blutung trotz Druck zunehmend?","Ist die Blutung trotz Druck zunehmend","quote"],"blut_varizen_10":["Bestehen weitere blutende Varizen?","Weitere blutende Varizen","label"],"blut_sonst_01":["Kommt die Blutung aus einem Shunt oder Katheter?","Kommt die Blutung aus einem Shunt oder Katheter","quote"],"blut_sonst_02":["Ist der Zugang herausgerutscht/beschädigt?","Ist der Zugang herausgerutscht/beschädigt","quote"],"blut_sonst_03":["Ist die Blutung durch Druck kontrollierbar?","Ist die Blutung durch Druck kontrollierbar","quote"],"blut_sonst_04":["Bestehen Kreislaufprobleme?","Kreislaufprobleme","label"],"blut_sonst_05":["Nimmt die Person Blutverdünner?","Einnahme von Blutverdünnern","label"],"blut_sonst_06":["Besteht eine Dialysebehandlung?","Eine Dialysebehandlung","label"],"blut_sonst_07":["Ist eine Gerinnungsstörung bekannt?","Ist eine Gerinnungsstörung bekannt","quote"],"blut_sonst_08":["Ist die Blutung wiederholt?","Ist die Blutung wiederholt","quote"],"blut_sonst_09":["Besteht eine Entzündung an der Stelle?","Eine Entzündung an der Stelle","label"],"blut_sonst_10":["Ist der Zugang weiterhin in Funktion?","Ist der Zugang weiterhin in Funktion","quote"],"vergiftung_sub":["Welche Vergiftung/Exposition steht im Vordergrund?","Welche Vergiftung/Exposition steht im Vordergrund","quote"],"vergiftung_pilz_01":["Begannen die Beschwerden innerhalb weniger Stunden nach der Pilzmahlzeit?","Begannen die Beschwerden innerhalb weniger Stunden nach der Pilzmahlzeit","quote"],"vergiftung_pilz_02":["Wurden Fliegenpilz/Pantherpilz oder eine ähnliche Amanita-Art vermutet?","Wurden Fliegenpilz/Pantherpilz oder eine ähnliche Amanita-Art vermutet","quote"],"vergiftung_pilz_03":["Bestehen Schwindel, Verwirrtheit oder Halluzinationen?","Schwindel, Verwirrtheit oder Halluzinationen","label"],"vergiftung_pilz_04":["Wechseln Unruhe und starke Müdigkeit/Benommenheit?","Wechseln Unruhe und starke Müdigkeit/Benommenheit","quote"],"vergiftung_pilz_05":["Bestehen Zuckungen oder Krampfanfälle?","Zuckungen oder Krampfanfälle","label"],"vergiftung_pilz_06":["Bestehen auffällig weite Pupillen oder Sehstörungen?","Auffällig weite Pupillen oder Sehstörungen","label"],"vergiftung_pilz_07":["Ist die Atmung auffällig langsam oder oberflächlich?","Ist die Atmung auffällig langsam oder oberflächlich","quote"],"vergiftung_pilz_08":["Sind weitere Personen nach derselben Pilzmahlzeit betroffen?","Sind weitere Personen nach derselben Pilzmahlzeit betroffen","quote"],"vergiftung_pilz_09":["Ist die Pilzart bzw. der Pilzrest bekannt?","Ist die Pilzart bzw. der Pilzrest bekannt","quote"],"vergiftung_pilz_10":["Sind Pilzreste, Verpackung oder Fotos vorhanden?","Sind Pilzreste, Verpackung oder Fotos vorhanden","quote"],"pantherina_01":["Begannen die Beschwerden innerhalb weniger Stunden nach der Pilzmahlzeit?","Begannen die Beschwerden innerhalb weniger Stunden nach der Pilzmahlzeit","quote"],"pantherina_02":["Wurden Fliegenpilz/Pantherpilz oder ähnliche Amanita-Arten vermutet?","Wurden Fliegenpilz/Pantherpilz oder ähnliche Amanita-Arten vermutet","quote"],"pantherina_03":["Bestehen Schwindel, Verwirrtheit oder Halluzinationen?","Schwindel, Verwirrtheit oder Halluzinationen","label"],"pantherina_04":["Wechseln Unruhe und starke Müdigkeit/Benommenheit?","Wechseln Unruhe und starke Müdigkeit/Benommenheit","quote"],"pantherina_05":["Bestehen Myoklonien/Zuckungen oder Krämpfe?","Myoklonien/Zuckungen oder Krämpfe","label"],"pantherina_06":["Bestehen auffällig weite Pupillen oder Doppelbilder?","Auffällig weite Pupillen oder Doppelbilder","label"],"pantherina_07":["Ist die Atmung auffällig langsam oder oberflächlich?","Ist die Atmung auffällig langsam oder oberflächlich","quote"],"pantherina_08":["Sind weitere Personen nach derselben Pilzmahlzeit betroffen?","Sind weitere Personen nach derselben Pilzmahlzeit betroffen","quote"],"bauch_ileus_01":["Können noch Winde abgehen?","Können noch Winde abgehen","quote"],"bauch_ileus_02":["Ist seit längerer Zeit kein Stuhlgang mehr möglich?","Ist seit längerer Zeit kein Stuhlgang mehr möglich","quote"],"bauch_ileus_03":["Ist der Bauch deutlich gebläht oder gespannt?","Ist der Bauch deutlich gebläht oder gespannt","quote"],"bauch_ileus_04":["Bestehen wellenförmige/kolikartige Schmerzen?","Wellenförmige/kolikartige Schmerzen","label"],"bauch_ileus_05":["Besteht wiederholtes Erbrechen?","Wiederholtes Erbrechen","label"],"bauch_ileus_06":["Gab es frühere Bauchoperationen?","Gab es frühere Bauchoperationen","quote"],"bauch_ileus_07":["Ist ein Leisten-/Narbenbruch bekannt?","Ist ein Leisten-/Narbenbruch bekannt","quote"],"bauch_ileus_08":["Besteht eine ausgeprägte Verstopfung nach sehr großer Obstmenge wie Orangen/Mandarinen?","Eine ausgeprägte Verstopfung nach sehr großer Obstmenge wie Orangen/Mandarinen","label"],"bauch_ileus_09":["Besteht der Verdacht auf einen Darmverschluss (Ileus)?","Der Verdacht auf einen Darmverschluss (Ileus)","label"],"erkrankung_typ":["Welche Erkrankung bzw. welches Beschwerdebild liegt vor?","Welche Erkrankung bzw. welches Beschwerdebild liegt vor","quote"],"erkrankung_bd_01":["Wurde bereits ein Blutdruck gemessen?","Wurde bereits ein Blutdruck gemessen","quote"],"erkrankung_bd_02":["Welcher Blutdruckbereich wurde gemessen?","Welcher Blutdruckbereich wurde gemessen","quote"],"erkrankung_bd_03":["Ist der Blutdruckwert bzw. die Blutdruckstörung bereits bekannt?","Ist der Blutdruckwert bzw. die Blutdruckstörung bereits bekannt","quote"],"erkrankung_bd_04":["Bestehen gleichzeitig starke Kopfschmerzen, Sehstörungen, Brustschmerzen, Atemnot oder neurologische Auffälligkeiten?","Gleichzeitig starke Kopfschmerzen, Sehstörungen, Brustschmerzen, Atemnot oder neurologische Auffälligkeiten","label"],"erkrankung_bd_05":["Nimmt die Person Blutdruck- oder Herzmedikamente?","Nimmt die Person Blutdruck- oder Herzmedikamente","quote"],"erkrankung_bd_06":["Wurden die Medikamente wie verordnet eingenommen?","Wurden die Medikamente wie verordnet eingenommen","quote"],"erkrankung_bd_07":["Bestehen Schwindel, Schwäche oder Kollapsneigung?","Schwindel, Schwäche oder Kollapsneigung","label"],"erkrankung_dm_01":["Welche Diabetes-Situation liegt vor?","Welche Diabetes-Situation liegt vor","quote"],"erkrankung_dm_02":["Wurde der Blutzucker gemessen?","Wurde der Blutzucker gemessen","quote"],"erkrankung_dm_03":["Wurde der Blutzucker gemessen?","Wurde der Blutzucker gemessen","quote"],"erkrankung_dm_04":["Welcher Blutzuckerbereich wurde gemessen?","Welcher Blutzuckerbereich wurde gemessen","quote"],"erkrankung_dm_05":["Welcher Blutzuckerbereich wurde gemessen?","Welcher Blutzuckerbereich wurde gemessen","quote"],"erkrankung_dm_06":["Ist die Person ungewöhnlich apathisch, teilnahmslos oder schwer weckbar?","Ist die Person ungewöhnlich apathisch, teilnahmslos oder schwer weckbar","quote"],"erkrankung_dm_07":["Ist die Person verwirrt, sehr schläfrig oder bewusstseinsgetrübt?","Ist die Person verwirrt, sehr schläfrig oder bewusstseinsgetrübt","quote"],"erkrankung_dm_08":["Bestehen Zittern, Kaltschweißigkeit, Heißhunger oder ausgeprägte Schwäche?","Zittern, Kaltschweißigkeit, Heißhunger oder ausgeprägte Schwäche","label"],"erkrankung_dm_09":["Bestehen starker Durst oder häufiges Wasserlassen?","Starker Durst oder häufiges Wasserlassen","label"],"erkrankung_dm_10":["Bestehen Übelkeit, Erbrechen oder Bauchschmerzen?","Übelkeit, Erbrechen oder Bauchschmerzen","label"],"erkrankung_dm_11":["Ist eine Insulintherapie bekannt?","Ist eine Insulintherapie bekannt","quote"],"erkrankung_dm_12":["Wurde Insulin oder ein Diabetesmedikament heute bereits angewendet?","Wurde Insulin oder ein Diabetesmedikament heute bereits angewendet","quote"],"erkrankung_dm_13":["Kann die Person selbstständig trinken und schlucken?","Kann die Person selbstständig trinken und schlucken","quote"],"erkrankung_Allergie / Hautausschlag_allergie1":["Gab es einen möglichen Auslöser wie Nahrung, Medikament oder Stich?","Gab es einen möglichen Auslöser wie Nahrung, Medikament oder Stich","quote"],"erkrankung_Durchfall_diarr1":["Kann die Person ausreichend trinken?","Kann die Person ausreichend trinken","quote"],"erkrankung_Erbrechen / Übelkeit_vomit1":["Kann die Person Flüssigkeit bei sich behalten?","Kann die Person Flüssigkeit bei sich behalten","quote"],"erkrankung_Fieber_fever1":["Wie hoch ist die gemessene Körpertemperatur?","Wie hoch ist die gemessene Körpertemperatur","quote"],"erkrankung_Fieber_fever2":["Sind Hände und Füße warm oder kalt?","Sind Hände und Füße warm oder kalt","quote"],"erkrankung_Fieber_fever3":["Friert die Person oder besteht Schüttelfrost?","Friert die Person oder besteht Schüttelfrost","quote"],"erkrankung_Fieber_fever4":["Leidet die Person deutlich unter dem Fieber oder wirkt sie deutlich beeinträchtigt?","Leidet die Person deutlich unter dem Fieber oder wirkt sie deutlich beeinträchtigt","quote"],"erkrankung_Fieber_fever5":["Kann die Person ausreichend trinken bzw. Flüssigkeit bei sich behalten?","Kann die Person ausreichend trinken bzw. Flüssigkeit bei sich behalten","quote"],"erkrankung_Fieber_fever6":["Bestehen Atemnot oder auffällige Atmung?","Atemnot oder auffällige Atmung","label"],"erkrankung_Fieber_fever7":["Ist die Person wach, ansprechbar und altersentsprechend orientiert?","Ist die Person wach, ansprechbar und altersentsprechend orientiert","quote"],"erkrankung_Fieber_fever8":["Bestehen auffällige Hautveränderungen, punktförmige Einblutungen oder eine ungewöhnliche Hautfarbe?","Auffällige Hautveränderungen, punktförmige Einblutungen oder eine ungewöhnliche Hautfarbe","label"],"erkrankung_Fieber_fever9":["Gab es einen Krampfanfall oder ungewöhnliche Zuckungen im Zusammenhang mit dem Fieber?","Gab es einen Krampfanfall oder ungewöhnliche Zuckungen im Zusammenhang mit dem Fieber","quote"],"erkrankung_Fieber_fever10":["Wie lange besteht das Fieber ungefähr?","Wie lange besteht das Fieber ungefähr","quote"],"erkrankung_Grippe / Erkältung_cold1":["Besteht hohes Fieber oder Schüttelfrost?","Hohes Fieber oder Schüttelfrost","label"],"erkrankung_Harnverhalt_urine1":["Ist ein Harnkatheter vorhanden?","Ist ein Harnkatheter vorhanden","quote"],"erkrankung_Hyperventilation_hyper1":["Ist die Person stark ängstlich oder panisch?","Ist die Person stark ängstlich oder panisch","quote"],"erkrankung_Infektionskrankheiten_infection1":["Bestehen Atemnot oder Kreislaufprobleme?","Atemnot oder Kreislaufprobleme","label"],"erkrankung_Schwindel_dizzy1":["Bestehen zusätzlich neue Sprach-, Seh-, Gesichts- oder Lähmungszeichen?","Zusätzlich neue Sprach-, Seh-, Gesichts- oder Lähmungszeichen","label"],"erkrankung_Medizinische Hilfeleistung / sonstige Erkrankung_other1":["Bestehen aktuell Atemnot, Brustschmerz, Bewusstseinsstörung oder starke Schmerzen?","Aktuell Atemnot, Brustschmerz, Bewusstseinsstörung oder starke Schmerzen","label"],"erkrankung_apathie_01":["Wirkt die Person ungewöhnlich apathisch, teilnahmslos oder deutlich verändert?","Wirkt die Person ungewöhnlich apathisch, teilnahmslos oder deutlich verändert","quote"],"erkrankung_apathie_02":["Ist die Person nur schwer weckbar oder nicht zuverlässig ansprechbar?","Ist die Person nur schwer weckbar oder nicht zuverlässig ansprechbar","quote"],"hitze_27":["Bestehen / haben Sie Brustschmerzen?","/ haben Sie Brustschmerzen","label"],"hitze_28":["Bekommt er/sie genügend Luft, um normal zu sprechen?","Bekommt er/sie genügend Luft, um normal zu sprechen","quote"],"hitze_29":["Ist er/sie anders als sonst oder reagiert langsam?","Ist er/sie anders als sonst oder reagiert langsam","quote"],"kollaps_27":["Bekommt er/sie genügend Luft, um normal zu sprechen?","Bekommt er/sie genügend Luft, um normal zu sprechen","quote"],"kollaps_28":["Hat er/sie Brustschmerzen?","Hat er/sie Brustschmerzen","quote"],"kollaps_29":["Bekommt er/sie genügend Luft, um normal zu sprechen?","Bekommt er/sie genügend Luft, um normal zu sprechen","quote"],"kollaps_30":["Hat er/sie gekrampft?","Hat er/sie gekrampft","quote"],"kollaps_31":["Liegt ein Diabetes vor?","Liegt ein Diabetes vor","quote"],"kollaps_32":["Wie lange gehen die Beschwerden?","Wie lange gehen die Beschwerden","quote"],"kollaps_33":["Ist der Blutzucker bekannt bzw. wurde er gemessen?","Ist der Blutzucker bekannt bzw. wurde er gemessen","quote"],"kollaps_34":["Ist die Person nach der Messung bzw. nach den Diabetes-Beschwerden wach und ansprechbar?","Ist die Person nach der Messung bzw. nach den Diabetes-Beschwerden wach und ansprechbar","quote"],"kopf_27":["Haben die Schmerzen plötzlich / schlagartig begonnen?","Haben die Schmerzen plötzlich / schlagartig begonnen","quote"],"kopf_28":["Haben Sie öfter mal Kopfschmerzen?","Haben Sie öfter mal Kopfschmerzen","quote"],"kopf_29":["Ist die Person frei zugänglich?","Freier Zugang zur Person","label"],"kopf_30":["Bekommt er/sie genug Luft und kann normal sprechen?","Bekommt er/sie genug Luft und kann normal sprechen","quote"],"kopf_31":["Hat er/sie geklappt / ist er/sie kollabiert?","Hat er/sie geklappt / ist er/sie kollabiert","quote"],"kopf_32":["Ist die Person verwirrt oder wirkt sie ungewöhnlich / verändert?","Ist die Person verwirrt oder wirkt sie ungewöhnlich / verändert","quote"],"krampf_27":["Krampft er/sie immer noch?","Krampft er/sie immer noch","quote"],"krampf_28":["Hat er/sie in den letzten Stunden weitere Krampfanfälle gehabt?","Hat er/sie in den letzten Stunden weitere Krampfanfälle gehabt","quote"],"krampf_29":["Ist er/sie jetzt wach?","Ist er/sie jetzt wach","quote"],"krampf_30":["Bekommt er/sie genügend Luft, um normal zu sprechen?","Bekommt er/sie genügend Luft, um normal zu sprechen","quote"],"krampf_31":["Ist die Person frei zugänglich?","Freier Zugang zur Person","label"],"krampf_32":["Kontrolle der Atmung möglich / erfolgt?","Kontrolle der Atmung möglich / erfolgt","quote"],"psyche_27":["Hat er/sie etwas angedeutet?","Hat er/sie etwas angedeutet","quote"],"psyche_28":["Wie will sich der Patient umbringen?","Wie will sich der Patient umbringen","quote"],"zugang_01":["Ist die Person frei zugänglich?","Freier Zugang zur Person","label"],"zugang_02":["Warum ist der Patient nicht frei zugänglich?","Warum ist der Patient nicht frei zugänglich","quote"],"verletzung_v49_mechanismus":["Wie kam es zu der Verletzung?","Wie kam es zu der Verletzung","quote"],"verletzung_v49_lokalisation":["Wo befindet sich die Verletzung hauptsächlich?","Wo befindet sich die Verletzung hauptsächlich","quote"],"verletzung_v49_tierart":["Um welches Tier handelt es sich?","Um welches Tier handelt es sich","quote"],"verletzung_v49_tierort":["Wo wurde die Person durch das Tier verletzt?","Wo wurde die Person durch das Tier verletzt","quote"],"verletzung_v49_tiergefahr":["Ist das Tier noch vor Ort und stellt es eine Gefahr für Patient oder Einsatzkräfte dar?","Ist das Tier noch vor Ort und stellt es eine Gefahr für Patient oder Einsatzkräfte dar","quote"],"verletzung_v49_stromart":["Um welche Stromart bzw. Stromquelle handelt es sich?","Um welche Stromart bzw. Stromquelle handelt es sich","quote"],"verletzung_v49_stromfrei":["Ist die Stromquelle sicher abgeschaltet und besteht kein weiterer Stromkontakt?","Ist die Stromquelle sicher abgeschaltet und besteht kein weiterer Stromkontakt","quote"],"verletzung_v49_stromverbrennung":["Bestehen sichtbare Strommarken oder Verbrennungen?","Sichtbare Strommarken oder Verbrennungen","label"],"verletzung_v49_taeter":["Ist der mögliche Täter noch vor Ort?","Ist der mögliche Täter noch vor Ort","quote"],"verletzung_v49_einvernehmlich":["Kann sicher gesagt werden, dass der sexuelle Kontakt nicht einvernehmlich war oder die Person dazu gezwungen wurde?","Kann sicher gesagt werden, dass der sexuelle Kontakt nicht einvernehmlich war oder die Person dazu gezwungen wurde","quote"],"verletzung_v49_sexverletzung":["Sind Verletzungen zurückgeblieben oder bestehen aktuell Blutungen, starke Schmerzen oder andere akute Beschwerden?","Sind Verletzungen zurückgeblieben oder bestehen aktuell Blutungen, starke Schmerzen oder andere akute Beschwerden","quote"],"verletzung_v49_vuenergie":["Welche besondere Unfallmechanik liegt vor?","Welche besondere Unfallmechanik liegt vor","quote"],"verletzung_v49_vueingeklemmt":["Ist eine Person eingeklemmt oder im Fahrzeug eingeschlossen?","Ist eine Person eingeklemmt oder im Fahrzeug eingeschlossen","quote"],"verletzung_v49_exposition":["Welche Art der Verletzung liegt vor?","Welche Art der Verletzung liegt vor","quote"],"verletzung_v49_expositionsquelle":["Ist die Gefahrenquelle noch vorhanden oder besteht weitere Expositionsgefahr?","Ist die Gefahrenquelle noch vorhanden oder besteht weitere Expositionsgefahr","quote"],"verletzung_v49_stichort":["Wo befindet sich die Stich-/Pfählungsverletzung?","Wo befindet sich die Stich-/Pfählungsverletzung","quote"],"verletzung_v49_sturzhoehe":["Aus welcher Höhe bzw. über wie viele Treppenstufen erfolgte der Sturz?","Aus welcher Höhe bzw. über wie viele Treppenstufen erfolgte der Sturz","quote"],"verletzung_v49_blutung":["Besteht eine starke oder nicht kontrollierbare Blutung?","Eine starke oder nicht kontrollierbare Blutung","label"],"verletzung_v49_atmung":["Bestehen aktuell Atemprobleme oder eine zunehmende Atemnot?","Aktuell Atemprobleme oder eine zunehmende Atemnot","label"],"verletzung_v49_bewusstsein":["Ist die Person wach und ansprechbar?","Wach und ansprechbar","label"],"verletzung_v49_schmerz":["Bestehen starke oder zunehmende Schmerzen?","Starke oder zunehmende Schmerzen","label"],"verletzung_v49_weitere":["Sind weitere Verletzungen, Beschwerden oder auffällige Symptome vorhanden?","Sind weitere Verletzungen, Beschwerden oder auffällige Symptome vorhanden","quote"],"verletzung_v49_zugang":["Ist die Person frei zugänglich?","Freier Zugang zur Person","label"],"verletzung_v49_zugang_grund":["Warum ist der Patient nicht frei zugänglich?","Warum ist der Patient nicht frei zugänglich","quote"],"verletzung_v49_allergie":["Bestehen nach Tierbiss/-stich aktuell Atemprobleme, Schwellungen, Kreislaufprobleme oder eine andere allergische Reaktion?","Nach Tierbiss/-stich aktuell Atemprobleme, Schwellungen, Kreislaufprobleme oder eine andere allergische Reaktion","label"],"verletzung_v49_stromsymptome":["Bestehen nach dem Stromunfall Bewusstseinsstörung, Herzbeschwerden, Krampfanfall oder andere auffällige Beschwerden?","Nach dem Stromunfall Bewusstseinsstörung, Herzbeschwerden, Krampfanfall oder andere auffällige Beschwerden","label"],"verletzung_v49_vublutung":["Gibt es neben der Unfallmechanik sichtbare Verletzungen oder Beschwerden, die besonders beachtet werden müssen?","Gibt es neben der Unfallmechanik sichtbare Verletzungen oder Beschwerden, die besonders beachtet werden müssen","quote"],"verletzung_v49_sexakut":["Bestehen aktuell starke Blutungen, Bewusstseinsstörungen, Atemprobleme oder andere akute Beschwerden?","Aktuell starke Blutungen, Bewusstseinsstörungen, Atemprobleme oder andere akute Beschwerden","label"],"verletzung_v49_expositionsbereich":["Welche Körperregion ist hauptsächlich betroffen?","Welche Körperregion ist hauptsächlich betroffen","quote"]};
function medicalDispatchFact54(q,v){
  if(v==null || (typeof v==='object' && !Array.isArray(v))) return "";
  const val=(Array.isArray(v)?v.join(", "):String(v)).trim();
  if(!val) return "";
  const entry=medicalDispatch54[q.id];
  const exact=entry && entry[0]===q.text;
  const label=exact && entry[2]==="label" ? entry[1] : null;
  if(label){
    if(val==="Ja") return label+": bestätigt";
    if(val==="Nein") return label+": verneint";
    return label+": "+val;
  }
  // Ungeprüfte oder komplexe Aussagen bleiben wörtlich, ohne Befundinterpretation.
  return "Angabe zu „"+String(q.text||q.id).trim()+"“: "+val;
}
function dispatchAnswerFact(q,v){
  if(category==="medizin") return medicalDispatchFact54(q,v);
  if(v==null || (typeof v==='object' && !Array.isArray(v))) return "";
  const val=(Array.isArray(v)?v.join(", "):String(v)).trim();
  if(!val) return "";
  const text=String(q.text||q.id).trim().replace(/[?!]+$/, "");
  const status=/^ja$/i.test(val)?0:/^nein$/i.test(val)?1:/^(unklar|unsicher|unbekannt|nicht bekannt)/i.test(val)?2:-1;
  const mapped=dispatchLabels[q.id];
  if(mapped && status>=0 && dispatchSourceTexts[q.id]===text) return mapped[status];
  // Neutrale Wiedergabe: keine Umkehrung der Bedeutung bei negativen Fragen.
  const label=dispatchNeutralLabels[q.id];
  if(label && dispatchSourceTexts[q.id]===text) return `${label}: ${val}`;
  return `${text}: ${val}`;
}
// V5.5: Nur eindeutig identifizierte Routineangaben aus der Kurzfassung entfernen.
function dispatchQuestions55(){
  const qs=[...questions()];
  if(category==="medizin") for(const q of medicalFinalQuestions) if(!qs.some(x=>x.id===q.id)) qs.push(q);
  for(const q of Object.values(data.catalog?.[category]||{})) if(q?.id && q?.text && !qs.some(x=>x.id===q.id)) qs.push(q);
  return qs;
}
function dispatchProtocol55(){
  const qs=new Map(dispatchQuestions55().map(q=>[q.id,q]));
  return Object.entries(answers).map(([id,value])=>({id,question:qs.get(id)?.text||id,value,active:qs.has(id)?visible(qs.get(id)):null}));
}
function dispatchPriority55(q,v){
  const t=String(q.text||"");
  if(/atem|bewusst|reanim|blut|eingeklemmt|vermisst|gefahr|pressdrang|kind bereits sichtbar|explosion|strom|suizid|waffe|krampf/i.test(t)) return 0;
  if(/^(unklar|unsicher|unbekannt)/i.test(String(v))) return 1;
  if(v==="Nein") return 3;
  return 2;
}
function dispatchRoutine55(q,v){
  const t=String(q.text||"");
  if(q.id==="med_wem" && t==="Geht es um Sie oder um jemand anderen?" && v==="Fremdanrufer (Erwachsen)") return true;
  if(v==="Ja" && ((q.id==="med_spricht" && t==="Kann der Patient sprechen?") || (q.id==="med_zugang" && t==="Ist die Person frei zugänglich?"))) return true;
  if(category==="medizin" && answers.med_grund==="Geburt / Schwangerschaft"){
    if(q.id==="geburt_01" && t==="Besteht eine Schwangerschaft?" && v==="Ja" && answers.geburt_03==="Ja") return true;
    if(q.id==="geburt_02" && t==="Bestehen aktuell Wehen?" && v==="Ja" && answers.geburt_03==="Ja") return true;
    if(v==="Nein" && ((q.id==="geburt_09" && t==="Ist die Schwangerschaft bekannt als Risikoschwangerschaft?") || (q.id==="geburt_10" && t==="Ist eine Mehrlingsschwangerschaft bekannt?"))) return true;
  }
  return false;
}
function dispatchCompactFact55(q,v){
  const text=String(q.text||"").trim().replace(/[?!]+$/, "");
  const status=v==="Ja"?0:v==="Nein"?1:/^(unklar|unsicher|unbekannt)/i.test(String(v))?2:-1;
  if(status>=0 && dispatchLabels[q.id] && dispatchSourceTexts[q.id]===text) return dispatchLabels[q.id][status];
  if(v && typeof v==="object" && !Array.isArray(v)) return text+": "+JSON.stringify(v);
  return dispatchAnswerFact(q,v);
}
function dispatchText55(resources,reasons,stichwort){
  const parts=[], used=new Set();
  const add=x=>{if(x!=null && String(x).trim())parts.push(String(x).trim());};
  const take=(id,label)=>{used.add(id);const v=answers[id];if(v!=null && String(v).trim())add(label?`${label}: ${v}`:v);};
  if(stichwort?.name)add(stichwort.name); else if(stichwort?.code)add(stichwort.code);
  if(category==="medizin"){
    const d=answers.med_demografie||{};
    if(d.gender)add(d.gender);
    if(d.age!==undefined && d.age!==null && String(d.age).trim())add(`Alter ${d.age} J.`);
    used.add("med_demografie");used.add("med_personen");used.add("med_anzahl_genau");
    const count=answers.med_anzahl_genau||answers.med_personen;
    if(count)add(count==="1"||count===1?"1 Pat.":`${count} Betroffene`);
    if(answers.med_grund==="Geburt / Schwangerschaft" && /GYN/i.test(stichwort?.name||"")) used.add("med_grund"); else take("med_grund");take("erkrankung_typ");
    const dx=isInjuryReason()?bodyMapDiagnosis():null;used.add("verdachtsdiagnose");
    if(dx)add(`Verletzungsmuster: ${dx.primary} · Kategorie ${dx.category}`);
    else if(answers.verdachtsdiagnose && answers.med_grund!=="Geburt / Schwangerschaft")add(`Verdachtsdiagnose: ${answers.verdachtsdiagnose}`);
    const ids=answers.verletzung_v51_koerperkarte;
    used.add("verletzung_v51_koerperkarte");
    if(isInjuryReason()&&Array.isArray(ids)&&ids.length){
      const details=answers.verletzung_v51_koerperdetails||{};
      add(`Verletzung: ${ids.map(id=>`${injuryMapRegions.find(r=>r.id===id)?.label||id}${details[id]?` (${details[id]})`:""}`).join(", ")}`);
      if(isBurnMechanism())add(`Betroffene Körperoberfläche: ca. ${burnMapValue(new Set(ids)).toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1})} % VKOF`);
    }
    const symptoms=answers.verletzung_v51_symptome;
    if(isInjuryReason() && symptoms && typeof symptoms==='object')for(const [id,v] of Object.entries(symptoms)){if(v!=null && String(v).trim())add(`Verletzungsangabe ${id}: ${Array.isArray(v)?v.join(", "):String(v)}`);}
    take("atemfrequenz","AF");
    if(answers.deterioration)add(`Verschlechterung: ${({rea:"Herz-Kreislauf-Stillstand",noBreath:"Atemstillstand"})[answers.deterioration]||answers.deterioration}`);
    used.add("deterioration");
    for(const id of ["bewusstsein","atmung"]){if(answers[id])take(id,id==="atmung"?"Atmung":"Bewusstsein");}
  }
  if(category==="grossschaden" && !answers.gs_lage)add("Großschadenslage");
  if(category==="aufzug")add("Aufzugsnotruf");
  if(category==="thl")add(mode==="vu"?"Verkehrsunfall":mode==="wasser"?"Wasser-/Eisunfall":"");
  if(category==="aufzug" && answers.aufzug_medizin==="Ja"){
    const rtw=medicalRtwCount();add(`Medizinisches Stichwort: ${evaluateNotarzt().length?`N1R${rtw}`:`R${rtw}`} - ${medicalDispatchCategory()}`);
  }
  const qs=dispatchQuestions55();
  const facts=[];
  for(const q of qs){
    if(used.has(q.id)||!visible(q)||!Object.prototype.hasOwnProperty.call(answers,q.id))continue;
    used.add(q.id);
    if(dispatchRoutine55(q,answers[q.id])) continue;
    facts.push({priority:dispatchPriority55(q,answers[q.id]),text:dispatchCompactFact55(q,answers[q.id])});
  }
  facts.sort((a,b)=>a.priority-b.priority).forEach(f=>add(f.text));
  const hz=hazmatSummary();if(hz)add(`Gefahrgutlage: ${hz}`);
  if(answers.abfrage_bemerkung)add(`Zusatz: ${answers.abfrage_bemerkung}`);
  return [...new Set(parts)].join(" – ")||"Einsatz – weitere Angaben nicht verfügbar";
}

// V5.7: descriptive clauses, polarity preserved even for negatively worded questions.
function dispatchClause57(text){
  let t=String(text||'').trim().replace(/Mehrere Antworten möglich\.?$/i,'').trim().replace(/[?!]+$/,'');
  const lower=x=>x.charAt(0).toLowerCase()+x.slice(1);
  let m=t.match(/^(Besteht|Bestehen|Gibt es|Gab es|Liegt|Liegen) (.+)$/i);
  if(m){let x=m[2]; if(/^lieg/i.test(m[1]))x=x.replace(/ vor$/,''); return x;}
  m=t.match(/^(Ist|Sind|War|Waren|Hat|Haben|Kann|Können|Wurde|Wurden|Wird|Werden|Atmet|Reagiert|Nimmt|Begann|Begannen|Bekommt|Krampft|Strahlen|Tritt|Muss|Befindet sich|Befinden sich|Dauert|Verändert sich|Konnte|Raucht|Breitet sich|Wechseln) (.+)$/i);
  if(m){
    const verb=lower(m[1]), rest=m[2];
    const subject=rest.match(/^((?:die|der|das|eine|ein|mehrere|weitere|beide)\s+\S+|Personen|Kinder|Lippen\/Gesicht)\s+(.+)$/i);
    if(subject)return subject[1]+' '+verb+' '+subject[2];
    return rest+' ('+verb+')';
  }
  return t.replace(/^(Wie|Welche[rns]?|Welches|Wo|Was|Warum|Um welche)\s+/i,'Angabe: ');
}
function dispatchFact57(q,v){
  const t=String(q.text||'').trim().replace(/[?!]+$/,'');
  const exact=dispatchSourceTexts[q.id]===t||medicalDispatch54[q.id]?.[0]===q.text;
  const status=v==='Ja'?0:v==='Nein'?1:/^(unklar|unsicher|unbekannt|nicht bekannt)/i.test(String(v))?2:-1;
  if(exact&&dispatchLabels[q.id]&&status>=0)return dispatchLabels[q.id][status];
  const entry=medicalDispatch54[q.id];
  let label=exact&&(dispatchNeutralLabels[q.id]||(entry?.[2]==='label'?entry[1]:null));
  if(!label)label=dispatchClause57(t);
  if(status===0)return label;
  if(status===1)return 'Verneint: '+label;
  if(status===2)return 'Unklar: '+label;
  const value=Array.isArray(v)?v.join(', '):typeof v==='object'?JSON.stringify(v):String(v);
  return label+': '+value;
}
// V5.6: gemeinsame Kurztext-Ausgabe; unbekannte Katalogformulierungen bleiben explizit.
function dispatchText(resources,reasons,stichwort){
  if(category==='medizin' && answers.med_grund==='Geburt / Schwangerschaft') return dispatchText55(resources,reasons,stichwort);
  const prefix=stichwort?.name||stichwort?.code||'Einsatz';
  
  const qs=dispatchQuestions55();
  const active=qs.filter(q=>visible(q)&&Object.prototype.hasOwnProperty.call(answers,q.id));
  const used=new Set(), main=[], extra=[], negatives=[], uncertain=[];
  const push=(arr,t)=>{if(t&&!arr.includes(t))arr.push(t);};
  const join=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' und '+a.at(-1);
  const lower=t=>t.charAt(0).toLowerCase()+t.slice(1);
  const exact=(id)=>active.find(q=>q.id===id && (medicalDispatch54[id]?.[0]===q.text || dispatchSourceTexts[id]===String(q.text).trim().replace(/[?!]+$/,'')));
  const consume=(id,v)=>{if(exact(id)&&answers[id]===v){used.add(id);return true;}return false;};
  let patient='';
  if(category==='medizin'){
    const d=answers.med_demografie||{}, count=answers.med_anzahl_genau||answers.med_personen;
    patient=[count&&String(count)!=='1'?`${count} Betroffene`:'Pat.',d.gender?lower(String(d.gender)):'',d.age!=null&&String(d.age).trim()?`${d.age} J.`:''].filter(Boolean).join(' ');
    ['med_demografie','med_personen','med_anzahl_genau'].forEach(id=>used.add(id));
    if(answers.med_grund==='Unklares Geschehen'&&/UNKLAR/i.test(prefix))used.add('med_grund');
    if(consume('unklar_01','Ja'))push(main,'aktuell ansprechbar');
    if(consume('unklar_01','Nein'))push(main,'nicht wach und ansprechbar laut Angabe');
    if(consume('unklar_10','Ja'))push(main,'Krampfanfall angegeben');
    if(consume('unklar_06','Ja'))push(main,consume('unklar_03','Ja')?'Atemprobleme bei aktuell normaler Atmung':'Atemprobleme');
    if(consume('unklar_05','Ja'))push(main,'Blutungen');
    if(consume('unklar_04','Ja'))push(main,'sichtbare Verletzungen');
    const chest=consume('unklar_07','Ja'), belly=consume('unklar_08','Ja');
    if(chest||belly)push(extra,chest&&belly?'Brust- und Bauchschmerzen':chest?'Brustschmerzen':'Bauchschmerzen');
    if(consume('unklar_09','Ja'))push(extra,'neurologische Auffälligkeiten');
    consume('unklar_02','Ja');
  }
  // Bestehende Sonderangaben (Körperkarte, AF, Gefahrgut, Freitext) nicht verlieren.
  const priorFacts=new Set(active.map(q=>dispatchCompactFact55(q,answers[q.id])));
  const base=dispatchText55(resources,reasons,stichwort);
  const tail=base.startsWith(prefix+' – ')?base.slice(prefix.length+3):base===prefix?'':base;
  for(const t of tail.split(' – ')){
    if(!t||priorFacts.has(t)||t===answers.med_grund&&used.has('med_grund'))continue;
    if(category==='medizin'&&(t===answers.med_demografie?.gender||/^Alter .* J\.$|^1 Pat\.$| Betroffene$/.test(t)))continue;
    push(main,t);
  }
  for(const q of active){
    const v=answers[q.id];if(used.has(q.id)||dispatchRoutine55(q,v))continue;
    const entry=medicalDispatch54[q.id], text=String(q.text||'').trim().replace(/[?!]+$/,'');
    const verified=entry?.[0]===q.text;
    const label=verified&&entry[2]==='label'?entry[1]:null;
    const mapped=dispatchLabels[q.id]&&dispatchSourceTexts[q.id]===text;
    const critical=dispatchPriority55(q,v)===0;
    if(v==='Ja'&&label){push(critical?main:extra,label.replace(/^Zusätzlich /i,''));continue;}
    if(v==='Nein'&&label){push(negatives,label);continue;}
    if(/^(unklar|unsicher|unbekannt)/i.test(String(v))&&label){push(uncertain,label);continue;}
    if(mapped){push(critical?main:extra,dispatchCompactFact55(q,v));continue;}
    if(q.id==='med_grund'||q.id==='erkrankung_typ'){push(main,String(v));continue;}
    const fact=dispatchFact57(q,v);
    if(fact) {
      if(fact.startsWith('Verneint: '))push(negatives,fact.slice(10));
      else if(fact.startsWith('Unklar: '))push(uncertain,fact.slice(8));
      else push(critical?main:extra,fact);
    }
  }
  const sentences=[];
  if(patient||main.length)sentences.push([patient,join(main)].filter(Boolean).join(', '));
  if(extra.length)sentences.push((sentences.length?'Zusätzlich ':'')+join(extra));
  if(negatives.length)sentences.push('Verneint: '+join(negatives));
  if(uncertain.length)sentences.push('Unklar: '+join(uncertain));
  return prefix+(sentences.length?' – '+sentences.map(t=>t.replace(/[.]+$/,'')).join('. ')+'.':'');
}
function alarmierungVorschlag(reasons,resources){
  const out={rtw:false,nef:reasons.length>0,feuerwehr:resources.length>0,polizei:false,hinweise:[]};
  if(category==="medizin"){
    // RTW/NEF werden nicht separat als Ja/Nein ausgegeben: Die Auswahl
    // steht bereits im Rettungsdienst-Stichwort.
    out.rtw=true;
  }
  if(reasons.length) out.hinweise.push("NEF/Notarzt gemäß hinterlegtem Notarztindikationskatalog.");
  return out;
}
function currentResult(){
  const reasons=evaluateNotarzt(),stichwort=chooseStichwort(),aao=stichwort?data.aao?.[stichwort.id]||null:null;
  if(stichwort && !stichwort.volltext && aao?.volltext) stichwort={...stichwort,volltext:aao.volltext};
  const hz=hazmatSummary();
  let final=[];
  if(category==="aufzug") {
    // Aufzugsnotruf ist ein TH1-Einsatz. Die AAO für TH1 liefert die
    // Feuerwehrfahrzeuge; bei medizinischem Zusatz wird parallel das
    // medizinische Stichwort mit RTW/NEF ausgewertet.
    const th1=data.aao?.TH1;
    final=Array.isArray(th1?.resources)?th1.resources.slice():["HLF"];
  } else if(category==="brand"||category==="thl"||category==="abc") {
    // Nur tatsächlich zu alarmierende Feuerwehrmittel aus der AAO anzeigen.
    // Allgemeine Platzhalter wie "Feuerwehr" werden bewusst nicht ausgegeben.
    final=Array.isArray(aao?.resources)?aao.resources.filter(x=>!/^RTW$|^NEF$|Rettungsdienst|Notarzt/i.test(String(x).trim())):[];
  } else if(category==="grossschaden") {
    final=["Großschadenslage – lageabhängige Einsatzmittel prüfen"];
  }
  const unique=[...new Set(final.filter(Boolean).map(String))];
  const medicalStichwort=(category==="aufzug" && answers.aufzug_medizin==="Ja")
    ? (()=>{const nef=reasons.length>0,rtw=medicalRtwCount(),cat=medicalDispatchCategory(),prefix=nef?`N1R${rtw}`:`R${rtw}`;return {code:prefix,name:`${prefix} - ${cat}`};})()
    : null;
  return{reasons,resources:unique,stichwort,aao,medicalStichwort,alarmierung:alarmierungVorschlag(reasons,unique),dispatchText:dispatchText(unique,reasons,stichwort)};
}
async function recordAbort(reason, otherReason="") {
  const now=new Date();
  const baseReason=String(reason||"").trim();
  const extra=String(otherReason||"").trim();
  const abbruchgrund=baseReason==='Sonstiges' && extra ? `Sonstiges: ${extra}` : baseReason;
  const record={
    createdAt:now.toISOString(),
    datum:now.toLocaleDateString("de-DE",{day:"2-digit",month:"2-digit",year:"numeric"}),
    uhrzeit:now.toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit",second:"2-digit"}),
    abbruchgrund,
    status:"neu",
    category:category||"",
    categoryTitle:title(),
    mode:mode||""
  };
  try{
    await pushPublic("abbruchAbfragen",record);
    return true;
  }catch(e){
    console.error("Abbruch konnte nicht gespeichert werden",e);
    const msg=String(e?.message||e);
    alert("Der Abbruch konnte nicht gespeichert werden.\n\n"+msg);
    return false;
  }
}

async function recordUsage(){
  try{
    const key=mode==="fw"?"feuerwehr":mode==="vu"?"verkehrsunfall":mode==="wasser"?"wasserunfall":mode==="aufzug"?"aufzug":mode==="grossschaden"?"grossschaden":category||"sonstiges";
    await pushPublic("nutzungsereignisse",{category:key,categoryTitle:title(),createdAt:new Date().toISOString()});
  }catch(e){
    console.warn("Nutzungszähler konnte nicht gespeichert werden.",e);
  }
}
function openAbortReason(onDone){
  const reasons=["Böswilliger Anruf","Fehlanruf","Verschlechterung","Test","Servicefrage","Sonstiges"];
  openModal(`<div class="modal-title">⏹ Abfrage abbrechen</div><p class="hint">Bitte zuerst genau einen Grund auswählen. Erst danach wird „Abbruch speichern“ freigeschaltet.</p><div class="modal-buttons">${reasons.map((r,i)=>`<button type="button" class="abort-choice ${r==='Verschlechterung'?"danger-choice":""}" data-abort-reason="${i}">${r}</button>`).join("")}</div><div id="abortOtherWrap" style="display:none"><label for="abortOther">Grund für „Sonstiges“</label><textarea id="abortOther" class="modal-textarea" placeholder="Bitte Grund eintragen …"></textarea></div><div class="modal-actions"><button type="button" id="abortSave" disabled>Abbruch speichern</button><button type="button" class="secondary modal-close">Abbrechen</button></div>`);
  let selectedReason="";
  const modal=$('modalRoot');
  const choices=[...modal.querySelectorAll('[data-abort-reason]')];
  const save=$('abortSave');
  const otherWrap=$('abortOtherWrap');
  const otherInput=$('abortOther');
  choices.forEach(btn=>btn.addEventListener('click',()=>{
    selectedReason=reasons[Number(btn.dataset.abortReason)]||"";
    choices.forEach(x=>x.classList.toggle('selected',x===btn));
    const other=selectedReason==='Sonstiges';
    otherWrap.style.display=other?'block':'none';
    if(otherInput) otherInput.value='';
    save.disabled=!selectedReason;
    if(other) setTimeout(()=>otherInput?.focus(),0);
  }));
  save.onclick=async()=>{
    if(!selectedReason){alert('Bitte zuerst einen Abbruchgrund auswählen.');return;}
    const text=selectedReason==='Sonstiges'?String(otherInput?.value||'').trim():'';
    if(selectedReason==='Sonstiges'&&!text){alert('Bitte bei „Sonstiges“ einen Grund eintragen.');otherInput?.focus();return;}
    save.disabled=true; save.textContent='Speichert …';
    const ok=await recordAbort(selectedReason,text);
    if(ok){
      if(durationTimer)clearInterval(durationTimer);
      closeModal();
      if(typeof onDone==='function') await onDone();
      else location.href='ils.html';
    }else{
      save.disabled=false; save.textContent='Abbruch speichern';
    }
  };
  modal.querySelector('.modal-close').onclick=closeModal;
}

function finish(){const r=currentResult();const result={createdAt:new Date().toISOString(),category,mode,categoryTitle:title(),answers:{...answers},reasons:r.reasons,resources:r.resources,stichwort:r.stichwort,aao:r.aao,aaoCatalog:data.aao||{},medicalStichwort:r.medicalStichwort||null,alarmierung:r.alarmierung,dispatchText:r.dispatchText,protocol:dispatchProtocol55(),adjustments:[],rea:reaShown,partialExit:!reaShown&&steps>0,abfrageStatus:phaseText(),questionsAnswered:steps,abfragedauer:durationText()};if(durationTimer)clearInterval(durationTimer);sessionStorage.setItem("einsatzabfrage_result",JSON.stringify(result));location.href="ergebnis.html";}

function openModal(html){$("modalRoot").innerHTML=`<div class="modal-backdrop" id="modalBackdrop"><div class="modal-card">${html}</div></div>`;$("modalBackdrop").onclick=e=>{if(e.target.id==="modalBackdrop")closeModal();};}
function closeModal(){$("modalRoot").innerHTML="";}
function openDeterioration(){openModal(`<div class="modal-title">⚠️ Verschlechterung</div><p class="hint">Sofort den eingetretenen Zustand auswählen. Das Abfrageschema springt anschließend in den passenden Notfallpfad.</p><div class="modal-buttons"><button class="danger-choice" data-det="rea">🫀 Herz-Kreislauf-Stillstand</button><button class="danger-choice" data-det="noBreath">🫁 Atmet nicht mehr</button><button class="danger-choice" data-det="collapse">🧍 Umgefallen / kollabiert / bewusstlos</button><button class="danger-choice" data-det="seizure">⚡ Krampft</button><button class="danger-choice" data-det="dyspnea">🫁 Selbstanrufer – starke Atemnot</button></div><button class="secondary modal-close">Abbrechen</button>`);document.querySelectorAll("[data-det]").forEach(b=>b.onclick=()=>{const d=b.dataset.det;pushHistory();if(d==="rea"||d==="noBreath"){answers.bewusstsein="Bewusstlos";answers.atmung="Atemstillstand";answers.deterioration=d;reaShown=false;closeModal();showREA();return;}if(d==="collapse"){answers.med_grund="Kollaps / Kreislaufstörung";answers.bewusstsein_01="Ja";answers.deterioration="Umgefallen / kollabiert / bewusstlos";}if(d==="seizure"){answers.med_grund="Krampfanfall";answers.krampf_01="Ja";answers.deterioration="Krampft";}if(d==="dyspnea"){answers.med_grund="Atemstörung";answers.atem_01="Ja";answers.deterioration="Selbstanrufer – starke Atemnot";}closeModal();render();});document.querySelector(".modal-close").onclick=closeModal;}
function openRemark(){openModal(`<div class="modal-title">📝 Abfragebemerkung</div><p class="hint">Zusätzige wichtige Information. Sie wird im Zwischenergebnis, Alarmmittelvorschlag und Einsatztext berücksichtigt.</p><textarea id="remarkInput" class="modal-textarea" placeholder="Wichtige Zusatzinformation …">${String(answers.abfrage_bemerkung||"").replace(/</g,"&lt;")}</textarea><div class="modal-actions"><button id="saveRemark">Speichern</button><button class="secondary modal-close">Abbrechen</button></div>`);$("saveRemark").onclick=()=>{answers.abfrage_bemerkung=String($("remarkInput").value||"").trim();closeModal();render();};$("modalRoot").querySelector(".modal-close").onclick=closeModal;}
function openInterim(){const r=currentResult();openModal(`<div class="modal-title">📟 Zwischenergebnis / Voralarm</div><div class="interim-status"><strong>Abfragestatus:</strong> ${phaseText()} · ${steps} Fragen beantwortet · ⏱ ${durationText()}</div><div class="interim-box"><b>Einsatzstichwort</b><div>${r.stichwort?`${r.stichwort.code} – ${r.stichwort.name}`:"Noch kein eindeutiges Einsatzstichwort"}</div></div><div class="interim-box"><b>Alarmmittelvorschlag</b>${r.resources.length?r.resources.map(x=>`<div class="resource-row">• ${x}</div>`).join(""):"<div class='hint'>Aus den bisherigen Angaben noch kein konkretes Mittel ableitbar.</div>"}${answers.abfrage_bemerkung?`<div class="remark-live">📝 Zusatzinformation wird mit dem Einsatztext mitgeführt.</div>`:""}</div>${r.reasons.length?`<div class="alarm-banner">🚨 NEF / NOTARZT – hinterlegtes Kriterium ausgelöst</div>`:""}${answers.abfrage_bemerkung?`<div class="interim-box"><b>Abfragebemerkung</b><div>${answers.abfrage_bemerkung}</div></div>`:""}<div class="interim-box"><b>Einsatztext bisher</b><div class="dispatch">${r.dispatchText}</div></div><div class="modal-actions"><button class="modal-close">Abfrage fortsetzen</button><button id="finishInterim" class="action-exit">Ausstieg & Ergebnis</button></div>`);document.querySelector(".modal-close").onclick=closeModal;$("finishInterim").onclick=()=>{closeModal();finish();};}
function openAF(){stopBreath();breathSeconds=0;breathCount=0;breathRunning=false;openModal(`<div class="modal-title">🫁 Atemfrequenz</div><p class="hint">30 Sekunden zählen. Bei jedem Atemzug auf den großen Button tippen.</p><div class="af-display"><strong id="afSeconds">30</strong><span>Sekunden</span></div><div class="breath-count"><span>Atemzüge</span><strong id="afCount">0</strong></div><button id="breathStart" class="breath-main">▶ 30 Sekunden starten</button><button id="breathTap" class="breath-tap" disabled>ATEMZUG +1</button><div id="afResult" class="af-result hint">Noch keine Messung.</div><div class="modal-actions"><button class="secondary modal-close">Schließen</button></div>`);$("breathStart").onclick=startBreath;$("breathTap").onclick=()=>{if(breathRunning){breathCount++;$("afCount").textContent=breathCount;}};$("modalRoot").querySelector(".modal-close").onclick=closeModal;}
function startBreath(){stopBreath();breathSeconds=30;breathCount=0;breathRunning=true;$("afSeconds").textContent="30";$("afCount").textContent="0";$("breathTap").disabled=false;$("breathStart").textContent="⏱ Messung läuft …";breathTimer=setInterval(()=>{breathSeconds--;$("afSeconds").textContent=String(Math.max(0,breathSeconds));if(breathSeconds<=0){stopBreath();const af=breathCount*2;$("afResult").innerHTML=`<strong>Ergebnis: ${af}/min</strong><br>${af<8||af>30?"⚠️ deutlich auffällig – Ergebnis im Gesamtkontext bewerten.":af<12||af>20?"ℹ️ außerhalb des üblichen Erwachsenen-Richtbereichs.":"✓ im üblichen Erwachsenen-Richtbereich."}`;answers.atemfrequenz=`${af}/min (30 s: ${breathCount})`;}} ,1000);}
function stopBreath(){if(breathTimer){clearInterval(breathTimer);breathTimer=null;}breathRunning=false;}

$("deteriorationBtn").onclick=openDeterioration;$("interimBtn").onclick=openInterim;$("remarkBtn").onclick=openRemark;$("hazmatBtn")?.addEventListener("click",openHazmat);$("exitBtn").onclick=()=>openAbortReason(()=>{location.href="ils.html"});$("afBtn").onclick=openAF;$("reaBtn").onclick=openREAHelper;$("remarkQuick")?.addEventListener("input",e=>answers.abfrage_bemerkung=e.target.value);window.addEventListener("nabs-abort-launcher",()=>openAbortReason(()=>{location.href="ils.html"}));
$("previousBtn")?.addEventListener("click",()=>{
  if(!history.length||reaShown)return;
  const last=history.pop();
  answers=clone(last.answers);
  steps=last.steps;
  reaShown=last.reaShown;
  render();
});
durationTimer=setInterval(updateDuration,1000);updateDuration();

try{
  const p=new URLSearchParams(location.search);
  category=p.get("category");
  mode=p.get("mode");
  if(!["medizin","brand","thl","grossschaden","aufzug"].includes(category)) throw new Error("Ungültige Kategorie");
  startTime=Date.now();
  if(mode==="vu") answers.thl_art="Verkehrsunfall";
  if(mode==="wasser") answers.thl_art="Wasser / Eis / Ertrinkungsunfall";
  $("categoryTitle").textContent=title();
  $("status").textContent="● Abfrage aktiv · lokale Grunddaten geladen";
  recordUsage();
  render();
  // Firebase wird nur im Hintergrund versucht. Die Bedienoberfläche bleibt dadurch
  // sofort benutzbar, auch wenn Auth/CDN/Netzwerk gerade nicht erreichbar ist.
  // Der vollständige Fragenkatalog wird erst nach dem ersten Rendern nachgeladen.
  // Dadurch erscheint die Abfrage auch auf langsameren PCs sofort.
  loadLocalCategoryInBackground().then(()=>loadRemoteInBackground());
}catch(e){
  console.error(e);
  $("status").textContent="⚠️ Abfrage konnte nicht geladen werden";
  $("questionText").textContent="Technischer Fehler beim Laden der Abfrage.";
  $("answerArea").innerHTML="<p class='hint'>Bitte die aktuelle ZIP-Version vollständig auf GitHub ersetzen.</p>";
}
