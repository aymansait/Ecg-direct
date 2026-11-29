

const RECORDINGS = [
  { id: "00014", label: "ECG 00014", base: `${import.meta.env.BASE_URL}ecg/00014_hr` },
  { id: "00021", label: "ECG 00021", base: `${import.meta.env.BASE_URL}ecg/00021_hr` },
  { id: "00029", label: "ECG 00029", base: `${import.meta.env.BASE_URL}ecg/00029_hr` },
  { id: "00031", label: "ECG 00031", base: `${import.meta.env.BASE_URL}ecg/00031_hr` },
  { id: "00033", label: "ECG 00033", base: `${import.meta.env.BASE_URL}ecg/00033_hr` },
];


const LEAD_NAMES = [
  "I", "II", "III", "AVR", "AVL", "AVF",
  "V1", "V2", "V3", "V4", "V5", "V6",
];

function parseHeader(headerText) {
  const lines = headerText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));

  const record = lines[0].split(/\s+/);
  const signalCount = Number(record[1]);
  const sampleRate = Number(record[2]);
  const sampleCount = Number(record[3]);

  if (
    signalCount !== 12 ||
    !Number.isFinite(sampleRate) ||
    !Number.isFinite(sampleCount)
  ) {
    throw new Error("Unsupported or invalid ECG header.");
  }

  const signals = lines.slice(1, signalCount + 1).map((line) => {
    const fields = line.split(/\s+/);
    const format = Number(fields[1]);

    // Example: 1000.0(0)/mV
    const calibration = fields[2].match(
      /^([\d.]+)(?:\((-?\d+)\))?(?:\/(.+))?$/
    );

    if (!calibration) {
      throw new Error(`Invalid calibration in header: ${line}`);
    }

    return {
      format,
      gain: Number(calibration[1]),
      baseline:
        calibration[2] !== undefined
          ? Number(calibration[2])
          : Number(fields[4] || 0),
      initialValue: Number(fields[5]),
      checksum: Number(fields[6]),
      description: fields.slice(8).join(" ") || "",
    };
  });

  if (signals.some((signal) => signal.format !== 16)) {
    throw new Error("Only 16-bit ECG recordings are supported.");
  }

  if (signals.some((signal) => !Number.isFinite(signal.gain) || signal.gain <= 0)) {
    throw new Error("Invalid ECG calibration.");
  }

  return { signalCount, sampleRate, sampleCount, signals };
}

function decodeInt16LE(buffer) {
  if (buffer.byteLength % 2 !== 0) {
    throw new Error("ECG data file has an invalid byte length.");
  }

  const view = new DataView(buffer);
  const samples = new Int16Array(buffer.byteLength / 2);

  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true);
  }

  return samples;
}

function validateChecksums(raw, header) {
  const { signalCount, sampleCount, signals } = header;

  for (let leadIndex = 0; leadIndex < signalCount; leadIndex++) {
    let sum = 0;

    for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex++) {
      sum = (sum + raw[sampleIndex * signalCount + leadIndex]) & 0xffff;
    }

    const expected = signals[leadIndex].checksum & 0xffff;

    if (sum !== expected) {
      throw new Error(
        `Checksum failed for lead ${LEAD_NAMES[leadIndex]}. Expected ${expected}, got ${sum}.`
      );
    }
  }
}


// Cache validated ECGs across workspace unmounts/tab switches.
// Failed requests are evicted so the next mount can retry.
const ECG_CACHE = new Map();

export async function loadECG(recording) {
  if (ECG_CACHE.has(recording.id)) return ECG_CACHE.get(recording.id);
  const pending = loadECGUncached(recording);
  ECG_CACHE.set(recording.id, pending);
  try {
    return await pending;
  } catch (error) {
    ECG_CACHE.delete(recording.id);
    throw error;
  }
}

async function loadECGUncached(recording) {
  const [headerResponse, dataResponse] = await Promise.all([
    fetch(`${recording.base}.hea`, { cache: "force-cache" }),
    fetch(`${recording.base}.dat`, { cache: "force-cache" }),
  ]);

  if (!headerResponse.ok || !dataResponse.ok) {
    throw new Error(`Could not load ${recording.label}. Check the files in public/ecg.`);
  }

  const headerText = (await headerResponse.text()).replace(/^\uFEFF/, "").trim();
  // Vite may return index.html with status 200 for a missing static asset.
  if (!headerText || headerText.startsWith("<") || !/^\S+\s+12\s+\d+/m.test(headerText)) {
    throw new Error(
      `Invalid ECG header response for ${recording.id}. Verify public${recording.base}.hea exists and is served as a WFDB header.`
    );
  }
  const dataBuffer = await dataResponse.arrayBuffer();
  const header = parseHeader(headerText);

  const raw = decodeInt16LE(dataBuffer);
  const expectedSamples = header.sampleCount * header.signalCount;

  if (raw.length !== expectedSamples) {
    throw new Error(
      `${recording.label}: expected ${expectedSamples} samples, found ${raw.length}.`
    );
  }

  validateChecksums(raw, header);

  const leads = {};

  for (let leadIndex = 0; leadIndex < header.signalCount; leadIndex++) {
    const signal = header.signals[leadIndex];
    const values = new Float32Array(header.sampleCount);

    for (let sampleIndex = 0; sampleIndex < header.sampleCount; sampleIndex++) {
      const digitalValue =
        raw[sampleIndex * header.signalCount + leadIndex];

      // Convert digital units to millivolts.
      values[sampleIndex] =
        (digitalValue - signal.baseline) / signal.gain;
    }

    leads[LEAD_NAMES[leadIndex]] = values;
  }

  return {
    id: recording.id,
    label: recording.label,
    sampleRate: header.sampleRate,
    sampleCount: header.sampleCount,
    duration: header.sampleCount / header.sampleRate,
    leads,
    checksumValidated: true,
  };
}

export async function loadAllECGs() {
  return Promise.all(
    RECORDINGS.map((recording) => loadECG(recording))
  );
}

export { RECORDINGS, LEAD_NAMES };
