from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from pydantic import BaseModel, ConfigDict

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models import Course, StudyTimetable, User
from app.services.seed import ensure_user_seed

router = APIRouter(prefix="/study-timetable", tags=["learning"])

DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


class StudyTimetableOut(BaseModel):
    id: str
    day_of_week: int
    # Filled from DAYS below; the ORM property is not always resolved by
    # Pydantic's attribute mode, which made every response fail validation.
    day: str = ""
    time: str
    subject: str
    course_id: str | None = None
    studied: bool = False
    model_config = ConfigDict(from_attributes=True)


class StudyTimetableCreate(BaseModel):
    day_of_week: int
    time: str
    subject: str
    course_id: str | None = None


@router.get("", response_model=list[StudyTimetableOut])
def list_entries(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ensure_user_seed(db, user)
    rows = db.scalars(select(StudyTimetable).where(StudyTimetable.user_id == user.id)).all()
    out = []
    for r in rows:
        o = StudyTimetableOut.model_validate(r)
        o.day = DAYS[r.day_of_week % 7]
        out.append(o)
    return out


@router.post("", response_model=StudyTimetableOut)
def create_entry(payload: StudyTimetableCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ensure_user_seed(db, user)
    row = StudyTimetable(user_id=user.id, day_of_week=payload.day_of_week, time=payload.time, subject=payload.subject, course_id=payload.course_id)
    db.add(row)
    db.commit()
    db.refresh(row)
    o = StudyTimetableOut.model_validate(row)
    o.day = DAYS[row.day_of_week % 7]
    return o


@router.post("/{entry_id}/studied", response_model=StudyTimetableOut)
def mark_studied(entry_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.scalar(select(StudyTimetable).where(StudyTimetable.id == entry_id, StudyTimetable.user_id == user.id))
    if row is None:
        raise HTTPException(status_code=404, detail="Not found")
    if not row.studied:
        row.studied = True
        if row.course_id:
            course = db.scalar(select(Course).where(Course.id == row.course_id, Course.user_id == user.id))
            if course:
                course.lessons_done = min(course.lessons_total, course.lessons_done + 1)
        db.commit()
        db.refresh(row)
    o = StudyTimetableOut.model_validate(row)
    o.day = DAYS[row.day_of_week % 7]
    return o


@router.delete("/{entry_id}", status_code=204)
def delete_entry(entry_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.scalar(select(StudyTimetable).where(StudyTimetable.id == entry_id, StudyTimetable.user_id == user.id))
    if row is None:
        raise HTTPException(status_code=404, detail="Not found")
    db.delete(row)
    db.commit()