"use client";

export default function MultiDeviceShowcase() {
  return (
    <section className="rs-container" data-rs-reveal>
      <div className="rs-devices-panel">
        <h2 className="rs-h2">Built for every classroom device.</h2>
        <p className="rs-section-sub">
          Students can open the local exam link in a browser on school Wi-Fi. For online exams, use the school portal or the CogniTara Android app with your School ID.
        </p>

        <div className="rs-device-pills">
          <span className="rs-device-pill">Native Windows Studio</span>
          <span className="rs-device-pill">School portal</span>
          <span className="rs-device-pill">Android app</span>
        </div>

        <div className="rs-devices-stage">
          {/* Center-back Laptop displaying real CogniTara Studio Desktop */}
          <div className="rs-hw-laptop">
            <div className="rs-hw-laptop-notch" aria-hidden="true" />
            <div className="rs-hw-laptop-screen">
              <img
                src="/tour/01-studio-server.webp?v=240"
                alt="CogniTara Studio running natively on a Windows laptop"
                width={1600}
                height={1000}
                loading="lazy"
              />
            </div>
          </div>

          {/* Front-left Phone displaying real Student Mobile Dashboard */}
          <div className="rs-hw-phone">
            <div className="rs-hw-phone-island" aria-hidden="true" />
            <div className="rs-hw-phone-screen">
              <img
                src="/tour/device-mobile-student.webp"
                alt="CogniTara Student Portal on a mobile phone"
                width={520}
                height={1092}
                loading="lazy"
              />
            </div>
          </div>

          {/* Front-right Tablet displaying real Student Live Exam Room with Calculator */}
          <div className="rs-hw-tablet">
            <div className="rs-hw-tablet-screen">
              <img
                src="/tour/08-live-exam-room.webp?v=240"
                alt="CogniTara Live Exam Room with Scientific Calculator on a classroom tablet"
                width={1600}
                height={1000}
                loading="lazy"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
