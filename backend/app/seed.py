"""Optional demo data for local development.

    python -m app.seed            # create demo user + sample Bhopal data if the DB is empty

Demo login: demo@nexus.in / Demo@12345
Safe to run repeatedly: it never duplicates data or touches existing rows.
"""
from datetime import datetime, timedelta, timezone

from app.db import Base, SessionLocal, engine
from app.models.entities import Disruption, Parcel, Rider, User
from app.security import hash_password

DEMO_EMAIL = "demo@nexus.in"
DEMO_PASSWORD = "Demo@12345"

Z_MP = "MP Nagar & Habibganj"
Z_AR = "Arera Colony & Shahpura"
Z_KO = "Kolar Road"
Z_BA = "Bairagarh & TT Nagar"
Z_GO = "Govindpura"


def run():
    Base.metadata.create_all(bind=engine)
    now = datetime.now(timezone.utc)
    db = SessionLocal()
    try:
        if not db.query(User).filter(User.email == DEMO_EMAIL).first():
            db.add(User(full_name="Rajesh Kulkarni", company_name="Bhopal Swift Couriers Pvt. Ltd.",
                        email=DEMO_EMAIL, phone="98260 44120", password_hash=hash_password(DEMO_PASSWORD),
                        is_verified=True))
            print(f"Created demo user {DEMO_EMAIL} / {DEMO_PASSWORD}")
        else:
            print("Demo user already exists")

        if db.query(Rider).count() or db.query(Parcel).count() or db.query(Disruption).count():
            db.commit()
            print("Database already has operational data - skipping sample riders/parcels/disruptions.")
            return

        riders = {
            "vikram": Rider(name="Vikram Singh", phone="+91 98261 10294", vehicle_number="MP-04-AB-1120",
                            vehicle_type="2-Wheeler", capacity=45, status="On Delivery", zone=Z_MP),
            "amit": Rider(name="Amit Verma", phone="+91 94254 88210", vehicle_number="MP-04-EF-9021",
                          vehicle_type="2-Wheeler", capacity=45, status="On Delivery", zone=Z_AR),
            "rohit": Rider(name="Rohit Sharma", phone="+91 97550 33190", vehicle_number="MP-04-GH-3318",
                           vehicle_type="2-Wheeler", capacity=45, status="On Delivery", zone=Z_KO),
            "deepak": Rider(name="Deepak Patel", phone="+91 98930 61204", vehicle_number="MP-04-CD-4412",
                            vehicle_type="2-Wheeler", capacity=32, status="Unavailable", zone=Z_AR),
            "karan": Rider(name="Karan Rajput", phone="+91 93008 45120", vehicle_number="MP-04-KL-5509",
                           vehicle_type="Cargo Van", capacity=45, status="Available", zone=Z_MP),
            "suresh": Rider(name="Suresh Meena", phone="+91 99810 22745", vehicle_number="MP-04-JK-7740",
                            vehicle_type="2-Wheeler", capacity=40, status="Unavailable", zone=Z_GO),
        }
        db.add_all(riders.values())
        db.flush()  # assigns ids

        def parcel(tn, name, phone, addr, zone, status, prio, rider, mins_ago):
            return Parcel(tracking_number=tn, customer_name=name, customer_phone=phone, address=addr,
                          zone=zone, status=status, priority=prio,
                          rider_id=riders[rider].id if rider else None,
                          created_at=now - timedelta(minutes=mins_ago))

        db.add_all([
            parcel("NX-BPL-88412", "Ananya Deshmukh", "+91 98260 44120", "Plot 42, Zone II, MP Nagar, Bhopal 462011", Z_MP, "In Transit", "Urgent", "vikram", 120),
            parcel("NX-BPL-88409", "Siddharth Joshi", "+91 94250 11892", "E-4/88, Arera Colony, Bhopal 462016", Z_AR, "Delivered", "Standard", "amit", 150),
            parcel("NX-BPL-88451", "Meera Tiwari", "+91 97551 82014", "14, Sarvadharma C-Sector, Kolar Rd, Bhopal 462042", Z_KO, "Assigned", "High", "rohit", 14),
            parcel("NX-BPL-88374", "Prakash Agrawal", "+91 98932 71045", "Sector B, Govindpura Industrial Area, Bhopal 462023", Z_GO, "Failed", "Standard", "suresh", 200),
            parcel("NX-BPL-88468", "Farhan Qureshi", "+91 93001 55421", "12, Sant Hirdaram Nagar, Bairagarh, Bhopal 462030", Z_BA, "Pending", "High", None, 6),
            parcel("NX-BPL-88427", "Neha Saxena", "+91 98272 30911", "B-22, Shahpura Sector B, Bhopal 462016", Z_AR, "In Transit", "Standard", "amit", 95),
            parcel("NX-BPL-88415", "Rahul Jain", "+91 98270 55012", "Arera Colony E-4/22, Bhopal 462016", Z_AR, "In Transit", "Urgent", "deepak", 80),
            parcel("NX-BPL-88418", "Pooja Mishra", "+91 93290 18844", "Arera Colony E-4/51, Bhopal 462016", Z_AR, "Assigned", "Standard", "deepak", 75),
            parcel("NX-BPL-88421", "Imran Khan", "+91 98930 77123", "Shahpura Sector A, Bhopal 462016", Z_AR, "Assigned", "High", "deepak", 70),
            parcel("NX-BPL-88433", "Kavita Rathore", "+91 94250 90876", "TT Nagar, Near Roshanpura, Bhopal 462003", Z_BA, "Delivered", "Standard", "vikram", 240),
            parcel("NX-BPL-88436", "Sandeep Yadav", "+91 97524 66310", "Habibganj Crossing, Hoshangabad Rd, Bhopal 462024", Z_MP, "Delivered", "Standard", "vikram", 230),
            parcel("NX-BPL-88440", "Nisha Gupta", "+91 98271 40256", "Kolar Road, Sarvadharma, Bhopal 462042", Z_KO, "In Transit", "Standard", "rohit", 60),
            parcel("NX-BPL-88444", "Vivek Pandey", "+91 90090 12345", "DB City Mall Road, MP Nagar, Bhopal 462011", Z_MP, "Pending", "Standard", None, 25),
            parcel("NX-BPL-88460", "Rukhsar Ali", "+91 98931 20987", "Bairagarh, Sant Hirdaram Nagar, Bhopal 462030", Z_BA, "Cancelled", "Standard", None, 40),
        ])

        db.add_all([
            Disruption(disruption_type="Breakdown", severity="High", status="Open", rider_id=riders["deepak"].id,
                       description="Two-wheeler engine failure near Arera Colony E-4. Pending parcels need reassignment.",
                       created_at=now - timedelta(minutes=9)),
            Disruption(disruption_type="Unavailable", severity="High", status="Open", rider_id=riders["suresh"].id,
                       description="Rider on medical emergency leave in Govindpura. Remaining stops need cover.",
                       created_at=now - timedelta(minutes=24)),
            Disruption(disruption_type="Delay", severity="Medium", status="Open", rider_id=riders["vikram"].id,
                       description="Heavy traffic at Habibganj Crossing on Hoshangabad Rd, about +18 min delay.",
                       created_at=now - timedelta(minutes=31)),
            Disruption(disruption_type="Cancellation", severity="Low", status="Resolved", rider_id=None,
                       description="Customer cancelled NX-BPL-88460 before dispatch. Stop removed from route.",
                       created_at=now - timedelta(minutes=45)),
        ])
        db.commit()
        print("Seeded 6 riders, 14 parcels and 4 disruptions (Bhopal sample data).")
    finally:
        db.close()


if __name__ == "__main__":
    run()
