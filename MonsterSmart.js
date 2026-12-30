import udp from "@SignalRGB/udp";

/* Monster Smart Lighting for SignalRGB.
 * Drives the lights' own live Chroma feed over the local network: no cloud, no account, no saved presets touched.
 * All numbers are little-endian.
 *   hello    to :64000   u16 1, u16 token, u16 port, char[16] serial (or "ALL_DEVICE")
 *   control  to :64000   u8 2, on, mode (0 live, 1 solid color), r, g, b, brightness, zone, char[16] serial, u8 temporary
 *   colors   to :port    u16 3, u16 token, 5 x (r, g, b)
 *   status   reply       u8 0, on, mode, r, g, b, brightness, zone, char[16] serial, u8 temporary */
const ZONES = 5;
const PORT = 64000;
const GROUP = "239.255.255.250";
const EVERYONE = "255.255.255.255";
const REASSERT_MS = 10000;	// picks the light back up after a power cut or after the phone app used it

export function Name() { return "Monster Smart Lights"; }
export function Version() { return "1.0.0"; }
export function Type() { return "network"; }
export function Publisher() { return "ftopete1980"; }
export function Size() { return [ZONES, 1]; }
export function DefaultPosition() { return [75, 70]; }
export function DefaultScale() { return 8.0; }
export function LedNames() { return ["Zone 1", "Zone 2", "Zone 3", "Zone 4", "Zone 5"]; }
export function LedPositions() { return [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]]; }
export function ImageUrl() { return "https://assets.signalrgb.com/devices/default/misc/usb-drive-render.png"; }
/* global
controller:readonly
discovery:readonly
LightingMode:readonly
forcedColor:readonly
shutdownColor:readonly
exitAction:readonly
delivery:readonly
reverseOrder:readonly
*/
export function ControllableParameters() {
	return [
		{property:"LightingMode", group:"lighting", label:"Lighting Mode", description:"Canvas follows the active effect. Forced shows one color.", type:"combobox", values:["Canvas", "Forced"], default:"Canvas"},
		{property:"forcedColor", group:"lighting", label:"Forced Color", min:"0", max:"360", type:"color", default:"#009bde"},
		{property:"shutdownColor", group:"lighting", label:"Shutdown Color", min:"0", max:"360", type:"color", default:"#ff8c28"},
		{property:"exitAction", group:"settings", label:"When SignalRGB closes", type:"combobox", values:["Shutdown color", "Turn off"], default:"Shutdown color"},
		{property:"reverseOrder", group:"settings", label:"Reverse direction", type:"boolean", default:"false"},
		{property:"delivery", group:"settings", label:"Send colors", description:"Both works everywhere. Direct or Multicast halves the network traffic if your light accepts it.", type:"combobox", values:["Both", "Direct", "Multicast"], default:"Both"},
	];
}

// ---------------------------------------------------------------- packets
const u16 = (v) => [v & 0xFF, (v >> 8) & 0xFF];
const random = (low, high) => low + Math.floor(Math.random() * (high - low));

function text16(text) {
	const out = new Array(16).fill(0);

	for(let i = 0; i < 15 && i < text.length; i++) {
		out[i] = text.charCodeAt(i);
	}

	return out;
}

function helloPacket(token, port, serial) {
	return [...u16(1), ...u16(token), ...u16(port), ...text16(serial)];
}

function controlPacket(on, mode, rgb, temporary, serial) {
	return [2, on, mode, ...rgb, 100, 0, ...text16(serial), temporary];
}

function hexToRgb(hex) {
	const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(String(hex));

	return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0, 0, 0];
}

/** Reads the serial out of a status reply, whether it arrives as bytes or as a string. */
function serialFrom(data) {
	const raw = typeof data === "string" ? data : Array.from(data ?? [], (b) => String.fromCharCode(b)).join("");
	const m = /[A-Z]{2}[A-Z0-9]{13}/.exec(raw);

	return m ? m[0] : undefined;
}

// ---------------------------------------------------------------- the light
let socket;
let token = 0;
let port = 0;
let lastAssert = 0;

function takeControl() {
	lastAssert = Date.now();
	socket.write(helloPacket(token, port, controller.serial), controller.ip, PORT);
	socket.write(controlPacket(1, 0, [0, 0, 0], 1, controller.serial), controller.ip, PORT);
}

export function Initialize() {
	device.setName(controller.name);
	device.setFrameRateTarget(30);

	if(socket) { socket.close(); }

	socket = udp.createSocket();
	token = random(1, 0xFFFF);
	port = random(50000, 60000);
	takeControl();
}

export function Render() {
	if(!socket) { return; }

	if(Date.now() - lastAssert > REASSERT_MS) { takeControl(); }

	const packet = [...u16(3), ...u16(token)];

	for(let i = 0; i < ZONES; i++) {
		const rgb = LightingMode === "Forced" ? hexToRgb(forcedColor) : device.color(reverseOrder ? ZONES - 1 - i : i, 0);
		packet.push(rgb[0], rgb[1], rgb[2]);
	}

	if(delivery !== "Multicast") { socket.write(packet, controller.ip, port); }

	if(delivery !== "Direct") { socket.write(packet, GROUP, port); }
}

export function Shutdown(SystemSuspending) {
	if(!socket) { return; }

	const off = SystemSuspending || exitAction === "Turn off";
	socket.write(controlPacket(off ? 0 : 1, 1, hexToRgb(shutdownColor), 0, controller.serial), controller.ip, PORT);
	socket.close();
	socket = undefined;
}

// ---------------------------------------------------------------- finding lights
class MonsterLight {
	constructor(ip, serial) {
		this.id = serial;
		this.serial = serial;
		this.ip = ip;
		this.name = `Monster Light ${serial.slice(-4)}`;
		this.announced = false;
	}

	update() {
		if(this.announced) { return; }

		this.announced = true;
		service.updateController(this);
		service.announceController(this);
	}
}

export function DiscoveryService() {
	this.IconUrl = "https://assets.signalrgb.com/devices/default/misc/usb-drive-render.png";
	this.scanner = undefined;
	this.scansLeft = 3;
	this.lastScan = 0;

	this.Initialize = function() {
		for(const light of this.saved()) {
			this.add(light.ip, light.serial);
		}
	};

	this.saved = function() {
		try {
			return JSON.parse(service.getSetting("lights", "list") || "[]");
		} catch (e) {
			return [];
		}
	};

	this.save = function(lights) {
		service.saveSetting("lights", "list", JSON.stringify(lights));
	};

	/** Adds a light, or updates its address if it moved. */
	this.add = function(ip, serial) {
		const known = service.getController(serial);

		if(known === undefined) {
			service.log(`Monster light found at ${ip}`);
			service.addController(new MonsterLight(ip, serial));
		} else if(known.ip !== ip) {
			service.log(`Monster light moved to ${ip}`);
			known.ip = ip;
			service.updateController(known);
		}

		const others = this.saved().filter((l) => l.serial !== serial);
		this.save([...others, { ip: ip, serial: serial }]);
	};

	this.remove = function(serial) {
		this.save(this.saved().filter((l) => l.serial !== serial));
		const known = service.getController(serial);

		if(known !== undefined) {
			service.suppressController(known);
			service.removeController(known);
		}
	};

	/** Says hello to one address, or to the whole network. Lights reply with their serial. */
	this.scan = function(ip) {
		this.lastScan = Date.now();

		if(this.scanner === undefined) {
			this.scanner = udp.createSocket();
			this.scanner.on("message", (msg) => {
				const serial = serialFrom(msg.data);

				if(serial !== undefined && msg.address) {
					this.add(String(msg.address).replace("::ffff:", ""), serial);
				}
			});
			this.scanner.on("error", (code, message) => service.log(`Search error: ${code} ${message}`));
			this.scanner.bind(0);
		}

		this.scanner.write(helloPacket(random(1, 0xFFFF), random(50000, 60000), "ALL_DEVICE"), ip || EVERYONE, PORT);
	};

	/** Used by the settings page. The serial is optional. */
	this.addManually = function(ip, serial) {
		if(!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) { return; }

		if(/^[A-Z0-9]{15}$/i.test(serial)) {
			this.add(ip, serial.toUpperCase());
		} else {
			this.scan(ip);
		}
	};

	this.Update = function() {
		// A search briefly takes a light's feed, so stop searching once the first few are done and a light is known.
		const wait = this.scansLeft > 0 ? 5000 : 60000;

		if((this.scansLeft > 0 || service.controllers.length === 0) && Date.now() - this.lastScan > wait) {
			this.scansLeft--;
			this.scan();
		}

		for(const cont of service.controllers) {
			cont.obj.update();
		}
	};

	this.Discovered = function() {};
}
