import { redirect } from "next/navigation";
import {getPublicStyleForPuuid} from "@/app/lib/naegun-shop-db";
import "@/app/components/shop/naegun-shop-ui.css";

import Header from "../../components/Header";
import Footer from "../../components/Footer";

import ProfileResultTopBar from "../../components/profile-search/result/ProfileResultTopBar";
import ProfileResultHero from "../../components/profile-search/result/ProfileResultHero";
import ProfileSummary from "../../components/profile-search/result/ProfileSummary";
import ProfileMatchHistory from "../../components/profile-search/result/ProfileMatchHistory";
import ProfileSidebar from "../../components/profile-search/result/ProfileSidebar";

import {
  getProfileByRiotId,
} from "../../lib/profile";

import "./profile-result.css";

// NGG_RATING_V2
import ProfileReviews from "../../components/rating/ProfileReviews";
import { getProfileRating } from "../../lib/user-rating";
import { getSession } from "../../lib/auth";


type Props = {
  searchParams: Promise<{
    gameName?: string;
    tagLine?: string;
  }>;
};


export default async function ProfileResultPage({
  searchParams,
}: Props) {

  const params =
    await searchParams;


  const gameName =
    params.gameName ?? "";


  const tagLine =
    params.tagLine ?? "";


  const profile =
    await getProfileByRiotId(
      gameName,
      tagLine
    );


  if (!profile) {
    redirect(
      "/profile-search"
    );
  }


  const ngStyle=await getPublicStyleForPuuid(profile.puuid);
  const ngRating=await getProfileRating(profile.puuid);
  const ngSession=await getSession().catch(()=>null);
  const ngCanDelete=ngSession?.role==="ADMIN"||ngSession?.role==="SUPER_ADMIN";

  return (
    <main className="profile-result-page">

      <Header active="profile" />


      <ProfileResultTopBar
        profile={profile}
      />


      <ProfileResultHero
        profile={profile}
        frameSku={ngStyle.frameSku}
        shopTitle={ngStyle.title}
        rating={ngRating.summary}
      />


      <section className="profile-result-content">

        <div className="profile-result-inner">

          <ProfileSummary
            profile={profile}
          />

          <ProfileReviews
            gameName={profile.gameName}
            tagLine={profile.tagLine}
            reviews={ngRating.reviews}
            canDelete={ngCanDelete}
          />


          <div className="profile-result-detail">

            <ProfileMatchHistory
              matches={
                profile.matches
              }
              puuid={profile.puuid}
            />


            <ProfileSidebar
              profile={profile}
            />

          </div>

        </div>

      </section>


      <Footer />

    </main>
  );
}
// NAEGUN_SHOP_V1
