import udp from "@SignalRGB/udp";

/* Monster Smart Lighting for SignalRGB.
 * Sends temporary colors straight to the light over the local network: no cloud, no account.
 * All numbers are little-endian.
 *   hello    to :64000   u16 1, u16 token, u16 port, char[16] serial (or "ALL_DEVICE" to find lights)
 *   control  to :64000   u8 2, on, mode (1 solid color), r, g, b, brightness, zone, char[16] serial, u8 temporary
 *   status   reply       u8 0, on, mode, r, g, b, brightness, zone, char[16] serial, u8 temporary
 * The light also has a 5-color live feed (message 3), but it flashes once per packet instead of holding the color. */
const PORT = 64000;
const EVERYONE = "255.255.255.255";
const CELLS = 14;
const HELPER_PORT = 8898;	// the optional helper program on this PC, needed for separate cells
const HELPER_GAP_MS = 500;
const HELPER_LOST_MS = 15000;
const MIN_GAP_MS = 50;		// at most 20 colors a second
const REFRESH_MS = 2000;	// repeats an unchanged color, so the light recovers after a power cut or the phone app

export function Name() { return "Monster Smart Lights"; }
export function Version() { return "1.2.0"; }
export function Type() { return "network"; }
export function Publisher() { return "ftopete1980"; }
export function Size() { return [CELLS, 1]; }
export function DefaultPosition() { return [75, 70]; }
export function DefaultScale() { return 8.0; }
export function LedNames() { return Array.from({ length: CELLS }, (_, i) => `Cell ${i + 1}`); }
export function LedPositions() { return Array.from({ length: CELLS }, (_, i) => [i, 0]); }
export function ImageUrl() { return "https://assets.signalrgb.com/devices/default/misc/usb-drive-render.png"; }
/* global
controller:readonly
discovery:readonly
LightingMode:readonly
colorMode:readonly
barColor:readonly
reverseOrder:readonly
forcedColor:readonly
shutdownColor:readonly
exitAction:readonly
*/
export function ControllableParameters() {
	return [
		{property:"LightingMode", group:"lighting", label:"Lighting Mode", description:"Canvas follows the active effect. Forced shows one color.", type:"combobox", values:["Canvas", "Forced"], default:"Canvas"},
		{property:"colorMode", group:"settings", label:"Colors", description:"Whole bar follows fast effects. Light's own effect leaves the light playing whatever it was set to. 14 cells changes at most every 10 seconds and needs the helper program.", type:"combobox", values:["Whole bar", "Light's own effect", "14 cells (slow)"], default:"Whole bar"},
		{property:"barColor", group:"settings", label:"Whole bar follows", description:"Brightest spot pulses as an effect passes over the light. Average is calmer and darker.", type:"combobox", values:["Brightest spot", "Average"], default:"Brightest spot"},
		{property:"reverseOrder", group:"settings", label:"Reverse cell order", type:"boolean", default:"false"},
		{property:"forcedColor", group:"lighting", label:"Forced Color", min:"0", max:"360", type:"color", default:"#009bde"},
		{property:"shutdownColor", group:"lighting", label:"Shutdown Color", min:"0", max:"360", type:"color", default:"#ff8c28"},
		{property:"exitAction", group:"settings", label:"When SignalRGB closes", type:"combobox", values:["Shutdown color", "Turn off"], default:"Shutdown color"},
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
let lastColor = "";
let lastSent = 0;
let helperSeen = 0;
let lastHelperSend = 0;

function sendColor(on, rgb, temporary) {
	socket.write(controlPacket(on, 1, rgb, temporary, controller.serial), controller.ip, PORT);
}

export function Initialize() {
	device.setName(controller.name);
	device.setFrameRateTarget(30);

	if(socket) { socket.close(); }

	socket = udp.createSocket();
	socket.on("message", (msg) => { if(isHelperReply(msg.data)) { helperSeen = Date.now(); } });
	socket.bind(0);
	lastColor = "";
	lastSent = 0;
	helperSeen = 0;
	lastHelperSend = 0;
}

function isHelperReply(data) {
	const raw = typeof data === "string" ? data : Array.from(data ?? [], (b) => String.fromCharCode(b)).join("");

	return raw.startsWith("MC1OK");
}

function readCells() {
	const cells = [];

	for(let i = 0; i < CELLS; i++) {
		const rgb = LightingMode === "Forced" ? hexToRgb(forcedColor) : device.color(reverseOrder ? CELLS - 1 - i : i, 0);
		cells.push([rgb[0], rgb[1], rgb[2]]);
	}

	return cells;
}

function average(cells) {
	return [0, 1, 2].map((c) => Math.round(cells.reduce((sum, cell) => sum + cell[c], 0) / CELLS));
}

/** The brightest cell, preferring real colors over white. */
function brightest(cells) {
	const score = (cell) => 2 * Math.max(...cell) - Math.min(...cell);

	return cells.reduce((best, cell) => (score(cell) > score(best) ? cell : best));
}

export function Render() {
	if(!socket || colorMode === "Light's own effect") { return; }

	const now = Date.now();

	if(colorMode === "14 cells (slow)") {
		if(now - lastHelperSend >= HELPER_GAP_MS) {
			lastHelperSend = now;
			socket.write([0x4D, 0x43, 0x31, ...text16(controller.serial), ...readCells().flat()], "127.0.0.1", HELPER_PORT);
		}

		// The helper shows the cells. If it isn't running, fall through and show one color.
		if(now - helperSeen < HELPER_LOST_MS) {
			lastColor = "";

			return;
		}
	}

	if(now - lastSent < MIN_GAP_MS) { return; }

	const cells = readCells();
	const rgb = barColor === "Average" ? average(cells) : brightest(cells);
	const color = rgb.join(",");

	if(color === lastColor && now - lastSent < REFRESH_MS) { return; }

	lastColor = color;
	lastSent = now;
	sendColor(1, rgb, 1);
}

export function Shutdown(SystemSuspending) {
	if(!socket) { return; }

	if(colorMode === "Light's own effect") {
		socket.close();
		socket = undefined;

		return;
	}

	const off = SystemSuspending || exitAction === "Turn off";
	sendColor(off ? 0 : 1, hexToRgb(shutdownColor), 0);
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
		// Search a few times at the start, then only while no light is known.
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
