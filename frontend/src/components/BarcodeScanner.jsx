import { useEffect, useRef, useState } from "react";

function BarcodeScanner({ onScan }) {
    const videoRef = useRef(null);
    const onScanRef = useRef(onScan);
    const [active, setActive] = useState(false);
    const [status, setStatus] = useState("");

    useEffect(() => {
        onScanRef.current = onScan;
    }, [onScan]);

    useEffect(() => {
        if (!active) return undefined;
        let mounted = true;
        let stream;
        let frameId;

        const stop = () => {
            if (frameId) cancelAnimationFrame(frameId);
            stream?.getTracks().forEach((track) => track.stop());
        };

        const start = async () => {
            if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
                setStatus("Camera scanning requires HTTPS or localhost. You can still enter or use a USB scanner in the barcode field.");
                setActive(false);
                return;
            }
            if (!("BarcodeDetector" in window)) {
                setStatus("This browser does not support camera barcode scanning. Enter the code or use a USB barcode scanner.");
                setActive(false);
                return;
            }

            try {
                const formats = await window.BarcodeDetector.getSupportedFormats();
                const usableFormats = ["ean_13", "code_128", "code_39", "upc_a"].filter((format) => formats.includes(format));
                if (!usableFormats.length) {
                    setStatus("This browser cannot scan the library's barcode formats. Enter the code or use a USB barcode scanner.");
                    setActive(false);
                    return;
                }

                stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: { ideal: "environment" } },
                    audio: false
                });
                if (!mounted) {
                    stop();
                    return;
                }
                videoRef.current.srcObject = stream;
                await videoRef.current.play();
                const detector = new window.BarcodeDetector({ formats: usableFormats });
                setStatus("Point the camera at the printed barcode.");

                const scanFrame = async () => {
                    if (!mounted || !videoRef.current || videoRef.current.readyState < 2) {
                        frameId = requestAnimationFrame(scanFrame);
                        return;
                    }
                    try {
                        const detections = await detector.detect(videoRef.current);
                        const value = detections.find((item) => item.rawValue)?.rawValue;
                        if (value) {
                            onScanRef.current(value);
                            setStatus(`Scanned ${value}.`);
                            setActive(false);
                            stop();
                            return;
                        }
                    } catch (error) {
                        setStatus(`Could not read the camera image: ${error.message}`);
                        setActive(false);
                        stop();
                        return;
                    }
                    frameId = requestAnimationFrame(scanFrame);
                };
                frameId = requestAnimationFrame(scanFrame);
            } catch (error) {
                if (!mounted) return;
                const detail = error.name === "NotAllowedError"
                    ? "Camera permission was denied. Allow camera access or enter the code manually."
                    : `Camera unavailable: ${error.message}`;
                setStatus(detail);
                setActive(false);
                stop();
            }
        };

        start();
        return () => {
            mounted = false;
            stop();
        };
    }, [active]);

    return (
        <div className="barcode-scanner">
            <button type="button" className="button-outline" onClick={() => {
                setStatus("");
                setActive((current) => !current);
            }}>
                {active ? "Stop camera" : "Scan with camera"}
            </button>
            {active && <video ref={videoRef} className="barcode-scanner-video" playsInline muted />}
            {status && <p role="status">{status}</p>}
        </div>
    );
}

export default BarcodeScanner;
